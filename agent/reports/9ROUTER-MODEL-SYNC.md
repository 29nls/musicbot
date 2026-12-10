# 9router provider sync — 2026-12-10

Sumber kebenaran: `GET https://r4lvj9y.abc-tunnel.us/v1/models` dengan kredensial
`HERMES_CUSTOM_R4LVJ9Y_ABC_TUNNEL_US_A4C8B23D_API_KEY` dari `~/.hermes/.env`.
Model yang benar-benar bisa dipanggil diuji dengan `POST /chat/completions`
(`max_tokens: 4`, satu model per request, tanpa paralel untuk menghindari rate limit).

## Hasil

| Ukuran | Sebelum | Sesudah |
|---|---|---|
| Model di `/models` | 141 | 141 |
| Model di `custom_providers.9router.models` | 223 (stale) | 141 |
| Profil yang sinkron | 1 dari 14 | 14 dari 14 |
| `discover_models` | tidak diset (picker menimpa daftar) | `false` di semua profil |
| `models_discovered: true` | ada (menandai katalog hasil auto-discovery) | dihapus |

## Model yang benar-benar menjawab (33 dari 141)

```
NB/MiniMax-M3, NB/MiniMax-M3.1-Flash, NB/claude-haiku-5-5, NB/deepseek-flash,
NB/deepseek-v4-flash, NB/deepseek-v4.1-flash, NB/deepseek-v4.1-flash-1017,
NB/nibierouter-free, cbai/deepseek-v4.1-flash, cbai/glm-5.1, cbai/glm-5.2,
cbai/glm-5v-turbo, cbai/kimi-k2.5, cbai/kimi-k2.6, cbai/kimi-k2.7, cbai/minimax-m3,
gemini/gemini-3-flash-preview, gemini/gemini-3.5-flash-lite, gemini/gemini-4-hydrogen,
nvidia/minimaxai/minimax-m3.1-flash, nvidia/poolside/laguna-xs-2.1,
oc/big-pickle, oc/deepseek-v4.1-flash-free, oc/flint-v1.1-free, oc/hy4-flash-free,
oc/iceman-free, oc/mimo-v2.6-flash-free, oc/muse-ember-1.1-free,
oc/nemotron-3.5-lightning-free, oc/nemotron-3.5-super-vl-free,
oc/seaglass-alpha-free, oc/subq-savant-1.4-free,
openrouter/meta/muse-ember-1.1:free
```

## Sebab 108 model sisanya gagal (bukan salah config)

| Jumlah | Sebab |
|---|---|
| 84 | `402` kredit upstream habis — `NB/*` (router.nibie.app): "Saldo tidak cukup. Kuota gratis 1jt token DeepSeek/hari" |
| 7 | `503` → upstream `404` — `nvidia/nemotron-*`, `nvclip`, `parakeet`, `riva-translate` tidak ada di endpoint NVIDIA |
| 6 | `400` `11102 service in...` — model `cbai/*` sudah tidak dilayani |
| 4 | `400` lain (protokol model menolak payload minimal) |
| 2 | `404 No active credentials` — `bansos` (provider `beat`) dan `uncen` (provider `AS`) |
| 2 | `410 ModelDeprecated` — `oc/beam-free`, `oc/flint-40b-free` |
| 3 | `502` / timeout / lain |

Daftar config sengaja memuat seluruh 141 id dari `/models`: itu katalog resmi router.
Model yang gagal karena saldo/deprecation tetap muncul di picker tetapi akan gagal saat
dipanggil. Menyaring daftar ke 33 yang lulus uji akan menghapus model yang pulih sendiri
begitu saldo diisi, jadi penyaringan dilakukan per keputusan operator, bukan otomatis.

## Yang berubah di disk

- `~/.hermes/config.yaml`
- `~/.hermes/profiles/harmony-*/config.yaml` (13 profil)
- `discover_models: false` ditambahkan supaya picker memakai daftar config, bukan hasil probe
  yang bisa menimpa daftar itu.
- `models_discovered: true` dihapus: penanda itu berarti "katalog hasil auto-discovery",
  dan katalognya sekarang dikurasi.

## Catatan penting

- `hermes config set custom_providers ...` menulis ke profil aktif (`$HERMES_HOME`), bukan ke
  config global. Saat uji, perintah itu menimpa blok `custom_providers` profil orchestrator
  dengan `- name: test`; blok dipulihkan dari `~/.hermes/config.yaml` dan sudah diverifikasi
  identik. Backup sementara sudah dihapus.
- `hermes doctor` menyarankan memindahkan entri ini ke `providers:` (skema v12+).
  Itu migrasi skema terpisah, belum dilakukan; bentuk `custom_providers:` masih dibaca.
- Gateway berjalan sejak 2026-12-09 10:17 UTC dan memegang config di memori. Perubahan
  berlaku untuk session baru; gateway perlu restart untuk memuat katalog baru.
- `bansos` tidak bisa dipakai sebagai model default: router menjawab
  `404 No active credentials for provider: beat`.

## Reproduksi

```bash
# 1. katalog live
curl -s -H "Authorization: Bearer $HERMES_CUSTOM_R4LVJ9Y_ABC_TUNNEL_US_A4C8B23D_API_KEY" \
  https://r4lvj9y.abc-tunnel.us/v1/models | jq -r '.data[].id' | sort

# 2. uji satu model
curl -s -X POST https://r4lvj9y.abc-tunnel.us/v1/chat/completions \
  -H "Authorization: Bearer $HERMES_CUSTOM_R4LVJ9Y_ABC_TUNNEL_US_A4C8B23D_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"model":"cbai/deepseek-v4.1-flash","messages":[{"role":"user","content":"ok"}],"max_tokens":4}'

# 3. verifikasi config terbaca
hermes config get custom_providers | tail -2   # discover_models: false
```
