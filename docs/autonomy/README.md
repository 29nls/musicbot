# Panduan Operator Pipeline Otonom

Cara menjalankan, menghentikan, dan memeriksa pipeline otonom Harmony. Latar
belakang desain ada di
[dokumen desain](../superpowers/specs/2026-12-03-harmony-autonomous-development-design.md).

## Alur satu kartu

Kartu bergerak di papan `harmony` lewat status:

`ready` -> `running` -> `review` -> `done`

1. `ready`: menunggu. Dispatcher gateway mengklaimnya saat ada slot kosong.
2. `running`: `harmony-dev` bekerja di worktree terisolasi
   `/home/flowpa/harmony-agent/.worktrees/<task-id>`, branch
   `harmony/<task-id>-<slug>`.
3. `review`: PR sudah dibuka ke `main`. PR wajib lolos tiga check:
   `CI / verify`, `Dashboard / verify`, `Dashboard / compose`, semuanya hijau.
4. `done`: `harmony-reviewer` sudah squash merge PR dan menghapus branch.

## Batas peran dan risiko

- Hanya `harmony-dev` yang implementasi: kode, tes, commit, push, buka PR.
  Ia tidak merge.
- Hanya `harmony-reviewer` yang me-review dan squash merge. Ia tidak mengubah
  implementasi saat review.
- Perubahan berisiko masuk `triage`: migrasi database, auth, permission,
  pembayaran, keamanan, workflow CI, konfigurasi deploy, dependency major,
  refactor arsitektur, dan diff lebih dari 5 file atau 300 baris.
- Tidak ada deploy. Pipeline berhenti di merge ke `main`; deploy tetap manual.

## Kontrol

Kill switch menghentikan pekerjaan baru; worker dan scout memeriksanya:

```bash
touch /home/flowpa/harmony-agent/.autonomy-paused   # berhenti
rm /home/flowpa/harmony-agent/.autonomy-paused      # lanjut lagi
```

Cron terjadwal:

```bash
hermes cron pause harmony-scout   # jeda scout
hermes cron resume harmony-scout  # lanjutkan
```

Perintah dari Discord (channel `#workflow`):

- `status harmony` - ringkasan papan, kartu blocked, dan PR terbuka.
- `pause autonomous` / `resume autonomous` - buat atau hapus kill switch.
- `lihat PR harmony` - PR terbuka dan status check.

## Memeriksa pipeline

```bash
hermes kanban boards   # pastikan board aktif `harmony`
gh pr checks <pr-url>  # check wajib harus hijau
```
