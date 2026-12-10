# DESIGN.md: arah visual dashboard Harmony

Berlaku untuk `dashboard/`. Filter slop-nya ada di `.agents/skills/antislop/`;
dokumen ini memberi arah, bukan aturan tambahan.

## Apa ini

Dashboard web untuk admin server Discord: memilih server, melihat konfigurasi bot,
mengubahnya, dan membaca hasil audit. Bukan halaman pemasaran, bukan aplikasi
konsumen. Orang datang untuk menyelesaikan satu hal lalu pergi.

## Posisi merek

**Harmony terasa seperti konsol operasional terang yang tenang, bukan aplikasi
Discord dan bukan SaaS generik.**

Referensi visual resmi: **continuance.ai**. Bahasa visualnya diukur dari sana:
halaman terang `#f4f4f4`, tinta `#343849`, tipografi mono untuk label log, judul
grotesque besar dengan tracking ketat, dan nol warna jenuh. Alasannya satu baris:
dashboard dibaca sebagai alat kerja 20 detik, jadi hierarki harus datang dari
ukuran, bobot, dan kontras tinta, bukan dari aksen warna.

Ini bukan meniru Discord. Kesamaan tugas (memilih guild, mengubah satu channel
log) tidak butuh kesamaan palet; palet gelap Discord justru memaksa aksen blurple
dan teks samar yang kontrasnya tipis di permukaan kecil.

## Tiga dial

**ENERGY 1 / RHYTHM 2 / MOTION 1**

- **ENERGY 1**: ini alat operasional. Tidak ada hero, tidak ada ajakan mendaftar,
  tidak ada angka pemasaran. Yang pertama terlihat selalu tugasnya.
- **RHYTHM 2**: sebagian besar halaman seragam (daftar server, form), dengan satu
  jeda yang disengaja: panel ringkasan status di atas form konfigurasi.
- **MOTION 1**: hanya transisi hover, focus, dan buka/tutup dialog. Tidak ada
  animasi masuk, parallax, atau hitungan angka. Skeleton musik tetap ada karena
  itu state memuat nyata, bukan dekorasi.

## Palet

Monokrom terang. Latar `#f4f4f4`, permukaan putih atau `#ececec`, tinta
`#343849`, satu abu redup yang tetap AA, dan tiga pasangan status terang. Tidak
ada warna jenuh; status dibaca dari teks dan bingkai, bukan dari saturasi.

| Peran | Hex | Dipakai untuk |
| --- | --- | --- |
| Latar halaman | `#f4f4f4` | `body` |
| Permukaan | `#ffffff` | kartu, panel, dialog, hasil pencarian |
| Permukaan naik | `#ececec` | tombol sekunder, ikon guild tanpa gambar, trek progres, placeholder artwork |
| Garis | `#bdbdbd` | border kontrol yang bisa ditekan |
| Garis redup | `#d9d9d9` | border kartu dan pemisah baris |
| Teks utama | `#343849` | isi, judul, nama server |
| Teks redup | `#5a5e6e` | subjudul mono, meta, bantuan field, tautan kembali |
| Tinta tombol primer | `#343849` | satu tombol utama per layar, teks `#ffffff` |
| Sukses | `#e6f4ea` / `#145c2e` | badge dan notice berhasil, bingkai `#8fbc9a` |
| Peringatan | `#fff4e0` / `#7a4a00` | badge `unknown`, notice DB atau Discord mati |
| Bahaya | `#fdecec` / `#9b1c1c` | notice gagal, kesalahan field |

Kontras terukur (WCAG AA butuh 4,5:1 untuk teks normal). Semua rasio dihitung
dari nilai hex di atas:

| Pasangan | Rasio |
| --- | --- |
| `#343849` di `#f4f4f4` | 10,56:1 |
| `#343849` di `#ffffff` | 11,62:1 |
| `#343849` di `#ececec` | 9,83:1 |
| `#ffffff` di `#343849` (tombol primer) | 11,62:1 |
| `#5a5e6e` di `#f4f4f4` | 5,86:1 |
| `#5a5e6e` di `#ffffff` | 6,44:1 |
| `#5a5e6e` di `#ececec` | 5,45:1 |
| `#343849` di `#ececec` (tombol sekunder) | 9,83:1 |
| `#145c2e` di `#e6f4ea` | 7,11:1 |
| `#7a4a00` di `#fff4e0` | 6,86:1 |
| `#9b1c1c` di `#fdecec` | 7,14:1 |
| `#9b1c1c` di `#ffffff` (kesalahan field) | 6,54:1 |

Batas: teks redup `#5a5e6e` adalah warna teks normal paling samar yang boleh
dipakai, dan hanya di atas `#f4f4f4`, `#ffffff`, atau `#ececec`. Jangan pakai abu
yang lebih terang untuk teks; kalau butuh lebih samar, pakai `disabled` (opasitas
sistem) bukan warna baru. Teks status selalu memakai warna teks pasangannya
(`#145c2e`, `#7a4a00`, `#9b1c1c`), tidak pernah teks utama di atas latar status.

## Tipografi

- Judul: grotesque sistem yang sudah terpasang
  (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`), tracking ketat
  `-0.02em` untuk judul halaman dan `-0.015em` untuk judul bagian. Ukuran besar
  datang dari skala, bukan dari dekorasi: 44 judul masuk, 36 judul halaman,
  20 judul bagian dan judul panel musik.
- Isi dan kontrol: keluarga sistem yang sama, 14px, berat 400, tinggi baris 1,5.
  Nol unduhan font baru; referensi memakai Roboto Mono untuk badan, tetapi
  dashboard ini tetap memakai font sistem agar tidak menambah beban unduhan
  untuk alat yang dibaca 20 detik.
- Label log dan meta: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
  pada 12 sampai 13px untuk subjudul halaman, bantuan field, label kontrol musik,
  badge status, posisi antrean, dan catatan izin. Mono menandai "ini data",
  sans menandai "ini ajakan". Jangan campur dalam satu baris kalimat.
- Tanpa huruf kapital semua. Label mono tetap huruf kalimat biasa.

## Spasi, radius, lebar

- Satuan dasar 4px. Nilai yang dipakai: 4, 8, 10, 12, 14, 16, 18, 24, 32, 64.
- Radius 8 untuk input dan tombol, 10 untuk baris kartu dan notice, 12 untuk
  panel, 999 hanya untuk badge status. Jangan membuat semua elemen pil.
- Lebar konten 960px. Halaman masuk 560px. Padding halaman `32px 20px 64px`.

## Komponen

- **Tombol primer**: tinta `#343849`, teks `#ffffff`, radius 8, padding
  `10px 18px`, berat 600. Maksimal satu per layar. Di panel musik, hierarki
  primer hanya pada Pause/Resume saat ada lagu diputar; aksi lain (Cari, Putar
  terpilih, Buat playlist, Putar playlist) adalah tombol sekunder berbingkai
  agar tidak ada dua tombol gelap yang bersaing.
- **Tombol sekunder**: latar `#ececec`, teks `#343849`, border 1px `#bdbdbd`.
  Untuk Keluar, Batal, Simpan perubahan kecil, dan semua aksi musik selain
  primer. Tombol kecil di dalam baris (Naik, Turun, Hapus) memakai latar putih
  dengan bingkai yang sama supaya terbaca sebagai kontrol di atas kartu putih.
- **Badge status**: selalu teks, tidak pernah warna saja, label mono 12px. `ok`
  hijau terang, `warn` kuning terang, `muted` abu `#ececec`. Badge `unknown`
  memakai `?` dan disertai kalimat penjelas.
- **Baris server**: kartu `#ffffff`, border `#d9d9d9`, radius 10, ikon 32px bulat.
  Ikon tanpa gambar memakai inisial di atas `#ececec`.
- **Input dan select**: latar `#ececec`, teks `#343849`, border `#bdbdbd`,
  radius 8. Label selalu terlihat di atas kontrol, bukan placeholder sebagai
  label. Di kartu musik, input berada di atas permukaan putih sehingga latar
  `#ececec` terbaca sebagai cekungan kontrol.
- **Notice**: satu blok dengan latar status terang, border 1px, radius 8 atau 10,
  padding `10px 12px`. Notice kegagalan memakai `role="alert"`.
- **Dialog konfirmasi**: satu dialog untuk semua perubahan besar, menyebut nilai
  lama. Panel putih, bingkai peringatan `#7a4a00`, scrim tinta transparan. Bukan
  dialog per field.
- **Progres dan artwork**: trek progres `#ececec` dengan isi tinta `#343849`;
  placeholder artwork `#ececec` berbingkai `#d9d9d9`. Tidak ada bayangan besar.

## State yang wajib ada

- **Kosong**: server tanpa hasil, guild tanpa channel, antrean kosong, playlist
  kosong. Jelaskan kenapa kosong dan apa langkah berikutnya. Jangan tampilkan
  kartu kosong.
- **Memuat**: tombol berubah teks dan `disabled` selama `busy`. Skeleton musik
  memakai gradasi terang `#ececec` ke `#ffffff` (satu-satunya gradien yang
  diizinkan, karena itu indikator memuat, bukan permukaan). Tidak ada spinner
  dekoratif.
- **Gagal**: notice dengan sebab yang boleh diketahui pengguna, plus satu langkah
  yang bisa dilakukan. Jangan menampilkan pesan internal.
- **Hanya baca**: saat Discord tidak menjawab, form tetap tampil, kontrol
  `disabled`, dan ada satu kalimat yang menyebut alasannya.

## Teks dan suara

- Bahasa Indonesia, sapaan "Anda", kalimat pendek, huruf kalimat biasa.
- Tombol menyebut aksi nyata: "Simpan perubahan", "Keluar", "Buka pengaturan".
  Bukan "Mulai", "Pelajari", "Jelajahi".
- Tanpa em dash. Tanpa kata pemasaran: seamless, powerful, revolusioner, AI-powered.
- Angka hanya dari sumber nyata. Tanpa angka, lebih baik daripada angka palsu.
- Nama modul dan field memakai katalog terjemahan yang sama dengan bot, supaya
  dashboard dan `/config` tidak pernah berbeda kalimat.

## Yang dilarang

Gradient permukaan, glassmorphism, glow, bayangan besar, latar grid, ikon
sparkle atau robot, badge "AI", emoji dekoratif, skeleton sebagai tangkapan
produk, animasi masuk, dua aksen bersamaan, blurple atau warna jenuh lain, dan
warna di luar tabel palet. Tema gelap `.discord` lama dilarang: tidak ada teks
terang di atas gelap, tidak ada permukaan `#232428` dan sekeluarganya.

## Mobile

Di bawah 720px semua menjadi satu kolom. Grid `auto-fit, minmax(260px, 1fr)`
sudah runtuh sendiri, tetapi tabel dan baris server harus diperiksa ulang: tidak
boleh ada overflow horizontal, teks tidak boleh keluar dari kartu, dan target
sentuh minimal 44px.

## Status implementasi

Sudah sesuai: palet terang monokrom di seluruh `dashboard/app/` dan
`dashboard/components/` (layout, globals, halaman masuk, daftar server,
konfigurasi, musik, ConfigForm, MusicDashboard, envBadge), skala tipografi
judul besar mono sistem, radius, lebar konten 960px, dan seluruh pasangan warna
teks lulus AA dengan rasio pada tabel di atas. Tidak ada hex gelap lama
(`#1e1f22`, `#232428`, `#2f3136`, `#3a3d44`, `#4e5058`, `#5865f2`, `#dbdee1`,
`#b5bac1`, `#949ba4`) yang tersisa di kode UI.

Aturan lintas komponen tinggal di `dashboard/app/globals.css`: `:focus-visible`
dengan outline tinta `#343849`, `cursor: pointer` untuk kontrol yang bisa
ditekan, transisi 120ms, penurunan opasitas saat `disabled`,
`prefers-reduced-motion`, dan satu media query untuk `.music-grid` di bawah
820px.

Belum sesuai:

- Gaya per komponen masih inline; `globals.css` hanya memuat aturan yang dipakai
  bersama. Ini pilihan sadar agar perubahan tetap surgical, bukan pekerjaan yang
  menunggu diselesaikan.
- Perilaku di bawah 720px bergantung pada `auto-fit` dan satu media query untuk
  grid musik; belum pernah diperiksa secara visual.

## Cara memakai

1. Baca `AGENTS.md` untuk aturan kerja.
2. Baca dokumen ini untuk arah: palet, tipografi, dial, dan suara.
3. Baca `.agents/skills/antislop/SKILL.md` sebagai filter, lalu kerjakan.
4. Sebelum menyerahkan UI, jalankan Delivery Gate dan laporkan PASS/FAIL per item
   dengan bukti.
