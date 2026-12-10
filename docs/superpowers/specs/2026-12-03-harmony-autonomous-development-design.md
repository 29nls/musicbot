# Desain: Pengembangan Otonom Harmony di Hermes

Tanggal: 2026-12-03
Status: menunggu persetujuan

## 1. Tujuan

Membuat loop pengembangan otonom di Hermes untuk repo Harmony yang dapat:

- mendeteksi dan memperbaiki bug, tes merah, lint, dan type error;
- meneliti update dependency serta fitur upstream yang relevan;
- mengerjakan fitur kecil dari PRD/README secara mandiri;
- menjalankan implementasi, verifikasi, review, dan merge tanpa campur tangan
  manusia selama CI dan review internal hijau;
- melaporkan hasil dan hambatan ke Discord.

Yang tidak termasuk: deploy ke produksi. Deploy tetap manual sampai ada pipeline
terpisah dengan health check dan rollback.

## 2. Keputusan yang sudah diambil

- Otonomi: **auto-merge kalau CI dan review internal hijau**.
- Tidak ada auto-deploy.
- Perubahan besar, migrasi database, perubahan auth/pembayaran/keamanan, dan
  perubahan workflow CI masuk antrean `triage` untuk diputuskan manusia.
- Agent bekerja di clone bersih, bukan di checkout kerja pengguna.

## 3. Kondisi saat ini

- Hermes Agent v0.23.6, gateway systemd aktif, Discord dan web search aktif.
- Belum ada cron job, profile khusus, project, atau papan Kanban untuk Harmony.
- Repo `29nls/musicbot` publik, default branch `main`, CI hijau.
- CI menjalankan lint, typecheck, test, build, dan job dashboard.
- `gh` belum login. SSH GitHub berfungsi sebagai `29nls`.
- Checkout `/home/flowpa/musicbot` memiliki beberapa file `.git` milik root,
  sehingga `git fetch` dan commit dari situ bisa gagal. Karena itu agent tidak
  memakai checkout ini.
- Baseline di clone bersih: `npm ci` sekitar 65 detik, 133 file tes dan 2.261
  tes lulus, typecheck lulus.

## 4. Arsitektur

Komponen:

1. **Clone agent** di `/home/flowpa/harmony-agent`.
   Clone penuh dari `git@github.com:29nls/musicbot.git`, tanpa `.env` produksi.
   Semua pekerjaan agent terjadi di sini atau di worktree di bawahnya.

2. **Profile Hermes**:
   - `harmony-dev`: implementer. Menjalankan kartu, menulis kode, tes, commit,
     push branch, dan membuka PR.
   - `harmony-reviewer`: reviewer. Memeriksa diff, menjalankan verifikasi,
     approve atau minta perubahan, lalu merge PR.
   Keduanya dibuat dengan `--clone` dari profile default supaya model dan
   kredensial provider ikut, tetapi tanpa channel messaging.

3. **Papan Kanban** `harmony`.
   Antrean durable untuk semua pekerjaan. Papan ini yang menyimpan status,
   dependensi, riwayat percobaan, handoff, dan hasil review.
   Default workdir papan: `/home/flowpa/harmony-agent` sehingga setiap kartu
   mendapat worktree git sendiri dan branch sendiri.

4. **Project** `harmony`.
   Menghubungkan papan ke clone agent. Kartu yang dibuat dengan
   `--project harmony` memakai worktree di bawah clone dan branch
   `harmony/<task-id>-<slug>`.

5. **Skill**:
   - `harmony-scout` di profile default: aturan riset dan pembuatan kartu.
   - `harmony-digest` di profile default: aturan laporan harian.
   - `harmony-implement` di profile `harmony-dev`: protokol implementasi,
     verifikasi, commit, PR, dan handoff.
   - `harmony-review` di profile `harmony-reviewer`: protokol review, merge,
     dan penolakan.
   Skill ini hidup di direktori profile Hermes, bukan di repo, supaya tidak
   menambah kode produk.

6. **Cron** di profile default:
   - `harmony-scout` dua kali sehari.
   - `harmony-digest` sekali sehari.
   Keduanya berjalan dengan `--workdir /home/flowpa/harmony-agent` supaya
   `AGENTS.md` repo ikut dimuat.

7. **Dispatcher Kanban** di gateway Hermes.
   Gateway yang sudah berjalan menjalankan dispatcher. Setiap tick ia mengambil
   kartu `ready`, mengklaimnya, dan menjalankan profile assignee di worktree
   kartu. Tidak perlu service baru.

8. **Discord sebagai control surface**.
   Bot Hermes yang sudah terhubung ke Discord memakai toolset `kanban` dan
   papan aktif `harmony`. Dari Discord kamu bisa meminta status, membuat kartu,
   melihat PR, menjeda, dan melanjutkan pipeline dengan bahasa biasa atau
   `/kanban`. Skill `harmony-control` di profile default memberi bot pola
   perintah yang konsisten. Ini bukan bot baru dan bukan gateway baru; worker
   tetap berjalan di background lewat Kanban.

### Kenapa Kanban, bukan cron tunggal atau `/goal`

Cron tunggal yang mengerjakan semuanya sulit dihentikan, tidak punya antrean,
tidak punya retry terstruktur, dan tidak punya audit trail per pekerjaan.
`/goal` hanya hidup di satu sesi dan hilang saat gateway restart. Kanban memberi
antrean durable, worktree terisolasi, retry, review, dan riwayat yang bisa
dibaca manusia. Cron tetap dipakai, tetapi hanya untuk pekerjaan yang memang
terjadwal: riset dan laporan.

## 5. Alur satu kartu

1. Scout membuat kartu di papan `harmony` dengan tujuan, acceptance criteria,
   perintah verifikasi, batas perubahan, dan sumber.
2. Dispatcher mengklaim kartu dan menjalankan `harmony-dev` di worktree kartu.
3. Worker membaca kartu, memeriksa `.autonomy-paused`, lalu menyiapkan
   dependency.
4. Worker mengimplementasikan perubahan sekecil mungkin sesuai kartu.
5. Worker menjalankan verifikasi lokal:
   - `npm run lint`
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - untuk perubahan dashboard: typecheck dan test di `dashboard/`
6. Worker commit, push branch, dan membuka PR ke `main`.
7. Worker menunggu CI PR hijau. Kalau merah, ia memperbaiki dan push ulang.
8. Worker memanggil `kanban_request_review` dengan reviewer
   `harmony-reviewer`.
9. Reviewer memeriksa diff, acceptance criteria, dan bukti verifikasi. Jika
   kurang, ia memanggil `kanban_request_changes`. Jika layak, ia memastikan CI
   hijau lalu merge squash dan menghapus branch.
10. Reviewer memanggil `kanban_complete` dengan ringkasan, file yang berubah,
    perintah verifikasi, dan risiko residual.
11. Digest harian merangkum kartu selesai, PR terbuka, kartu blocked, dan
    kegagalan CI.

## 6. Batas otonomi

### Boleh otomatis (`ready`)

- Tes, lint, typecheck, atau build yang merah di `main`.
- Bug dengan repro yang jelas dan tes regresi.
- Upgrade dependency patch/minor yang lolos seluruh tes.
- Perbaikan dokumentasi dan drift dokumen dengan kode.
- Fitur kecil yang memenuhi semua syarat:
  - maksimal 5 file dan 300 baris perubahan;
  - tidak menambah dependency baru;
  - tidak mengubah schema atau migrasi database;
  - tidak menyentuh auth, permission, pembayaran, atau keamanan;
  - tidak mengubah workflow CI atau konfigurasi deploy;
  - tercakup tes;
  - disebut di PRD, README, atau issue.

### Harus `triage` (manusia)

- Upgrade dependency major.
- Migrasi atau perubahan schema database.
- Perubahan auth, permission, pembayaran, atau keamanan.
- Dependency atau layanan eksternal baru.
- Refactor arsitektur.
- Perubahan workflow CI, branch protection, atau deploy.
- Fitur yang lebih besar dari batas di atas.

Reviewer menegakkan batas ini. Jika diff melewati batas, reviewer meminta
perubahan atau memblokir kartu.

### Penghentian

- `touch /home/flowpa/harmony-agent/.autonomy-paused` menghentikan pekerjaan
  baru. Worker dan scout memeriksa file ini dan berhenti dengan pesan yang
  jelas.
- `hermes cron pause <job>` menghentikan scout/digest.
- `hermes gateway stop` menghentikan dispatcher sekaligus.
- Tidak ada auto-deploy, jadi tidak ada jalur agent ke produksi.

### Rahasia

- Clone agent tidak berisi `.env` produksi.
- Token GitHub disimpan di `.env` profile, bukan di repo.
- Worker dilarang membaca atau mencetak isi `.env`, token, atau kredensial.
- PR dan kartu tidak boleh memuat rahasia, log mentah, atau data pribadi.

## 7. GitHub, CI, dan merge

Prasyarat: `gh` terautentikasi untuk repo `29nls/musicbot` dengan izin:

- contents: read/write (push branch dan merge)
- pull requests: read/write
- checks: read
- actions: read
- issues: read
- metadata: read

Cara yang disarankan: fine-grained personal access token yang dibatasi ke repo
`29nls/musicbot`, disimpan sebagai `GH_TOKEN` di `.env` profile
`harmony-dev` dan `harmony-reviewer`, serta di `.env` profile default untuk
scout. Alternatif: `gh auth login` sekali, lalu salin konfigurasi yang
diperlukan.

Branch protection `main`:

- wajib status check CI dan dashboard;
- tidak mewajibkan review GitHub, karena agent memakai akun yang sama dengan
  pemilik repo dan tidak bisa menyetujui PR sendiri;
- review internal Kanban tetap menjadi gerbang kualitas;
- force push dan delete branch dilarang;
- admin juga tunduk pada status check.

Kartu dibuat dengan `--completion-contract 29nls/musicbot` agar
`kanban_complete` memverifikasi status check yang diwajibkan. Jika branch
protection tidak tersedia atau nama check tidak cocok, reviewer memakai
fallback: menunggu `gh pr checks` hijau, merge, lalu mencatat bahwa kontrak
remote tidak dipakai.

Merge memakai squash merge dan menghapus branch. Tidak ada merge commit.

## 8. Jadwal dan pelaporan

Zona waktu: `Asia/Jakarta`.

- Scout: `0 7,19 * * *` (07:00 dan 19:00).
- Digest: `0 21 * * *` (21:00).
- Laporan dikirim ke channel Discord `#workflow`
  (`1577898159898632293`) di guild `awweawe`.

Scout:

- berhenti jika `.autonomy-paused` ada;
- berhenti jika sudah ada 4 kartu terbuka;
- membuat maksimal 2 kartu per run;
- memakai idempotency key agar tidak membuat kartu ganda;
- tidak mengimplementasikan apa pun.

Sumber yang diperiksa scout:

- status CI `main` dan PR terbuka;
- issue GitHub;
- `npm outdated` dan rilis upstream dependency utama
  (discord.js, shoukaku, Lavalink, Prisma, Node.js);
- TODO/FIXME di `src/` dan `tests/`;
- bagian PRD/README yang relevan.

Digest:

- ringkasan kartu selesai, berjalan, blocked, dan PR terbuka;
- status CI `main`;
- satu baris status: sehat atau butuh perhatian;
- tidak membuat kartu.

### Kontrol dari Discord

Di channel atau DM tempat bot Hermes diizinkan, contoh perintah:

- `status harmony` - ringkasan papan, kartu blocked, dan PR terbuka.
- `buat task: perbaiki tes X` - membuat kartu untuk `harmony-dev`.
- `pause autonomous` - membuat `.autonomy-paused`.
- `resume autonomous` - menghapus `.autonomy-paused`.
- `lihat PR harmony` - daftar PR terbuka dan status check.
- `/kanban list` - perintah bawaan Hermes untuk papan aktif.

Bot harus menjawab dengan ringkasan, bukan narasi tool. Jika papan aktif bukan
`harmony`, bot wajib memakai `--board harmony` atau memberi tahu pengguna.

Batas biaya dan konkurensi:

- maksimal 1 worker dan 1 reviewer berjalan bersamaan;
- maksimal 4 kartu terbuka;
- maksimal 1 jam per kartu (`max_runtime_seconds`), lalu kartu diblokir;
- model default mengikuti profile (`amd/DeepSeek-V4.1-Flash`).

## 9. Verifikasi end-to-end

Sebelum dianggap selesai, semua ini harus lulus:

1. `npm ci`, lint, typecheck, test, dan build lulus di clone agent.
2. Profile `harmony-dev` dan `harmony-reviewer` bisa dijalankan dengan
   `hermes -p ... chat -q` dan melihat repo.
3. Papan `harmony` dan project `harmony` tampil di `hermes kanban` dan
   `hermes project`.
4. Satu kartu canary kecil dikerjakan penuh:
   implementasi, branch, PR, CI hijau, review, merge squash, dan kartu `done`.
5. `gh pr view` menunjukkan PR benar-benar merged ke `main`.
6. Cron scout dijalankan manual dan berhasil membuat kartu tanpa duplikat.
7. Digest mengirim laporan ke Discord.
8. Kill switch `.autonomy-paused` membuat worker/scout berhenti.
9. Kartu yang melanggar batas (misalnya mengubah workflow CI) ditolak reviewer
   atau masuk `triage`, bukan merge.
10. Dari Discord, `status harmony` mengembalikan ringkasan papan yang benar.

Jika salah satu gagal, pipeline belum dianggap selesai. Kegagalan dicatat
sebagai batasan, bukan diklaim sebagai keberhasilan.

## 10. Non-goals

- Auto-deploy ke server produksi.
- Mengganti review manusia untuk perubahan berisiko tinggi.
- Menjalankan lebih dari satu worker paralel pada repo yang sama.
- Mengubah branch protection atau setting GitHub lain di luar yang tercantum.
- Membuat fitur besar yang belum ada di PRD/roadmap.

## 11. Risiko dan mitigasi

| Risiko | Mitigasi |
| --- | --- |
| Agent merge kode buruk | Branch protection, CI wajib, review internal, batas ukuran diff |
| Agent menyentuh file sensitif | Batas `triage`, larangan baca `.env`, token repo-scoped |
| Dua worker saling tabrak | Maksimal 1 worker, worktree terpisah, branch per kartu |
| Loop retry tak berhenti | `max_runtime_seconds`, `failure_limit`, kill switch |
| PR menumpuk | Maksimal 4 kartu terbuka, digest harian |
| Token bocor | Fine-grained token, tidak ada token di repo, PR tanpa rahasia |
| Check GitHub tidak tersedia | Fallback `gh pr checks` + catat batasan |

## 12. Yang perlu disiapkan pengguna

1. Fine-grained GitHub token untuk repo ini, atau menyetujui `gh auth login`.
2. Konfirmasi channel Discord `#workflow` sebagai tujuan laporan.
3. Konfirmasi jadwal 07:00/19:00 dan 21:00 WIB.

Sisanya dapat disiapkan oleh agent setelah desain ini disetujui.
