# Image Lavalink untuk CasaOS/ZimaOS.
#
# Kenapa image turunan, bukan bind mount:
#
# Di CasaOS, compose diletakkan di /DATA/AppData/<app>/ dan repositori hanya
# di-*clone* saat build. File `lavalink/application.yml` ikut ter-clone saat itu,
# tapi folder build dihapus sesudahnya — sehingga `volumes: ./lavalink/...`
# akan menunjuk ke berkas yang sudah tidak ada, dan container Lavalink gagal
# start dengan error yang tidak nyambung ke penyebabnya.
#
# `application.yml` sendiri **ikut dilacak Git**, jadi aman dimasukan ke image.
# Yang tidak ikut (Lavalink.jar) hanya dipakai untuk menjalankan Lavalink dari
# host saat pengembangan, bukan lewat image ini.

FROM ghcr.io/lavalink-devs/lavalink:4-alpine

# File konfigurasi sudah ada di image dasar dengan isi bawaan; menggantinya
# dengan milik repo membuat password & daftar plugin ikut terbawa.
COPY lavalink/application.yml /opt/Lavalink/application.yml

# Folder log & plugin tetap berupa named volume di compose supaya isinya
# bertahan melewati update image.
RUN mkdir -p /opt/Lavalink/logs /opt/Lavalink/plugins /opt/Lavalink/attachments \
 && chmod 0777 /opt/Lavalink/attachments

# apk butuh root; image dasar berjalan sebagai user `lavalink`.
USER root

# yt-dlp dipasang lewat pip, bukan paket Alpine: paket `yt-dlp` di Alpine 3.20
# (base image Lavalink ini) tertinggal di 2024.x, di bawah batas minimum
# 2026.08.19 yang terukur bisa mengekstrak audio YouTube, dan gejalanya adalah
# "Requested format is not available" saat memutar lagu. pip menyediakan rilis
# terbaru yang kompatibel dengan Python 3.12 di image ini.
#
# Biner ini tetap diperlukan supaya sumber `lavasrc.sources.ytdlp` punya
# binernya: image resmi Lavalink tidak memuatnya, dan tanpa biner itu pencarian
# `ytsearch:` kembali dilayani youtube-plugin -- yang kliennya ditolak YouTube
# untuk lagu musik ("This video requires login", lihat bagian "Musik tidak bisa
# dimuat" di README.md).
#
# `ffmpeg` wajib ada bersama yt-dlp, bukan pelengkap. Tanpa ffmpeg, sumber
# `ytdlp:` di LavaSrc menjawab `loadType: empty` untuk setiap identifier --
# termasuk URL yang yt-dlp sendiri berhasil ekstrak -- sehingga jalur ini
# terlihat menyala di log ("Registering YTDLP audio source manager...") tapi
# tidak pernah memutar apa pun. ffmpeg dipakai LavaSrc untuk mengubah hasil
# yt-dlp menjadi stream yang bisa dimainkan LavaPlayer.
RUN apk add --no-cache python3 py3-pip ffmpeg \
 && python3 -m pip install --break-system-packages --no-cache-dir 'yt-dlp>=2026.08.19'

# Wrapper yt-dlp: mengisi `thumbnail` dari `thumbnails[0]` sebelum JSON-nya
# sampai ke LavaSrc. Lihat komentar di dalam skripnya untuk alasan lengkap --
# singkatnya, LavaSrc 4.8.3 hanya membaca `thumbnail`, sementara mode
# `--flat-playlist` (yang wajib untuk mengisi `url`) hanya mengisi
# `thumbnails[]`. Tanpa wrapper ini `/v4/loadtracks` menjawab 500 dengan
# NullPointerException dari LavaPlayer.
COPY deploy/casaos/ytdlp-wrapper.sh /usr/local/bin/yt-dlp-lavasrc
RUN chmod 0755 /usr/local/bin/yt-dlp-lavasrc

# Plugin SoundCloud (soundy) karena sumber SoundCloud bawaan Lavalink sudah
# rusak. Jar diambil dari rilis GitHub; Lavalink memuatnya dari plugins/.
RUN mkdir -p /opt/Lavalink/plugins-bundled \
 && wget -q -O /opt/Lavalink/plugins-bundled/soundy-plugin-1.1.1.jar \
      https://github.com/lpaiu-cs/soundy-plugin/releases/download/v1.1.1/soundy-plugin-1.1.1.jar

# Kembalikan ke user bawaan image supaya runtime tidak berjalan sebagai root.
USER lavalink

# Salin jar soundy ke volume plugins (kalau belum ada) sebelum menjalankan
# Lavalink, karena named volume menutupi folder plugins bawaan image.
ENTRYPOINT ["sh", "-c", "cp -n /opt/Lavalink/plugins-bundled/*.jar /opt/Lavalink/plugins/ 2>/dev/null || true; exec java -jar /opt/Lavalink/Lavalink.jar"]