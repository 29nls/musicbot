# Harmony operations readiness checklist

Tanggal: 2026-12-08. Ini checklist operator, bukan perubahan runtime. Tidak ada
deploy yang dilakukan saat dokumen ini ditulis.

## 1. Lavalink dan DAVE

- [ ] `curl -H "Authorization: <LAVALINK_PASSWORD>" http://<lavalink>:2333/v4/info`
      melaporkan `version >= 4.2.0`.
- [ ] Image tag yang dipakai sekarang (`4-alpine`) sudah dipetakan ke
      `4.2.2-alpine` (diverifikasi dari label GHCR pada 2026-12-08), tetapi
      container yang benar-benar berjalan tetap harus dicek dengan perintah di
      atas; tag mengambang tidak membuktikan digest container.
- [ ] Uji playback nyata: `/play` menghasilkan audio yang terdengar dan
      `TrackStartEvent` diterima. Audio senyap tanpa error adalah gejala DAVE
      yang tidak kompatibel.
- [ ] `shoukaku` tetap 4.3.0 atau lebih baru; klien ini yang mengirim
      `channelId` di voice state.

## 2. Alert yang harus dipasang (tanpa stack baru)

Scrape `/metrics` yang sudah ada, lalu pasang alert berikut:

| Alert | Ekspresi | Untuk |
|---|---|---|
| Lavalink mati | `harmony_lavalink_connected == 0` selama 2 menit | audio berhenti total |
| Latensi tinggi | `harmony_lavalink_latency_ms > 500` selama 5 menit | playback tersendat |
| Error rate perintah | `harmony_command_error_rate > 0.01` selama 15 menit | KPI PRD §13 |
| Shard hilang | `harmony_fleet_instances < <jumlah shard yang diharapkan>` selama 5 menit | proses mati tanpa laporan |
| Voice ditutup berulang | `increase(harmony_voice_closed_total[15m]) > 3` | sesi voice tidak stabil (`4006`/`4009`) |
| Rejoin macet | `increase(harmony_voice_closed_total[30m]) - increase(harmony_voice_rejoined_total[30m]) > 3` | rejoin gagal berulang; cek izin/Lavalink |
| Perebutan lease | `increase(harmony_player_contention_total[15m]) > 0` | dua proses menyentuh guild yang sama; cek lease basi |

`harmony_lavalink_latency_ms` hanya muncul setelah sample pertama; alert harus
memakai `absent()` atau `unless` agar "belum pernah diukur" tidak dianggap
"latensi nol".

## 3. Sumber kegagalan lagu

`loadFailed` sekarang menulis field terstruktur:

```json
{"level":"warn","guildId":"...","track":"...","uri":"...","source":"youtube","msg":"Lagu gagal dimuat — lanjut ke berikutnya"}
```

- [ ] Kumpulkan minimal 14 hari, agregasi `count by source` dari log warning
      tersebut.
- [ ] Jangan mengambil keputusan poToken/OAuth sebelum ada angka per sumber.
- [ ] Kalau YouTube mendominasi dan plugin sudah 1.18.2, baru evaluasi jalur
      token; jangan memakai endpoint token publik.

## 4. Privileged intent

- [ ] Developer Portal → Bot → Privileged Gateway Intents: `Server Members`
      dan `Message Content` aktif.
- [ ] `BOT_INTENTS_MINIMAL=false` di production; mode minimal hanya untuk
      darurat dan mematikan welcome, autorole, automod, logging pesan.
- [ ] Catat tanggal reapplication tahunan. Ambang 10.000 unique users berlaku
      sejak 2026-06-10; jangan meminta intent yang tidak dipakai karena risiko
      close code 4014.
- [ ] `npm run perms:scan` dibandingkan dengan daftar intent di dokumentasi.

## 5. Redis

- [x] `redis-cli ping` → `PONG` (terverifikasi 2026-12-08 lewat probe langsung).
- [ ] `CONFIG GET maxmemory` dan `CONFIG GET maxmemory-policy`: `maxmemory=0`
      berarti tanpa batas; putuskan batas dan kebijakan eviction sebelum
      trafik naik. Jangan memakai `allkeys-lru` untuk lease/queue tanpa
      memahami akibatnya.
- [ ] Persistence (`appendonly`/RDB) dan backup diuji dengan restart:
      antrean/config harus bertahan.
- [ ] Uji tolak-tulis: matikan Redis sementara, pastikan dashboard menolak
      tulis dengan pesan jelas (bukan menulis lokal), lalu pulih ≤2 detik
      setelah Redis hidup.

## 6. Obfuscation dan dashboard

- [ ] Channel dengan flag `CHANNEL_OBFUSCATED` tidak masuk riwayat log, backup,
      atau nama tersimpan. Server backup dan event logging sudah memfilter;
      audit area baru sebelum menambah fitur yang membaca `channel.name`.
- [ ] `GET /guilds/{id}/channels` memang menghilangkan channel tanpa akses;
      jangan menganggap channel yang tidak muncul sebagai channel yang dihapus.

## 7. Voice status

- [ ] Status now-playing memakai `PUT /channels/{id}/voice-status`; 403/429
      hanya debug dan tidak menghentikan playback.
- [ ] Kalau status tidak muncul, cek izin bot di channel dan rate limit REST;
      jangan mengulang PUT per tick posisi.

## 8. Status deploy 2026-12-09

- Bot dan dashboard di-rebuild dari `c106610` dan sudah berjalan (`healthy`).
- `/ready` melaporkan `voice.closed=0`, `voice.rejoined=0`, `playerContention=0`; metrik
  `harmony_voice_closed_total` dan `harmony_fleet_*` sudah muncul di `/metrics`.
- `dns: [1.1.1.1, 9.9.9.9]` aktif di kedua container; `ExtServers` terbaca dua alamat dan nama
  service compose (`redis`, `lavalink`, `postgres`) tetap resolve.
- Image lama dan build cache dipangkas: 2.2 GB image + 4.9 GB cache dibebaskan, disk kembali 69%.

## 9. Batas yang masih terbuka

- Redis multi-proses belum diuji end-to-end: Redis hidup, tetapi dua proses Harmony
  yang berbagi satu Redis belum pernah dijalankan bersamaan.
- Rejoin voice otomatis belum pernah memulihkan `4006` nyata; baru terbukti unit test
  dan baru aktif sejak deploy 2026-12-09.
- Uji tulis dashboard saat Redis mati belum dilakukan (butuh jeda Redis sementara).