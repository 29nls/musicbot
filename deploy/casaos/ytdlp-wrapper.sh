#!/bin/sh
# Wrapper yt-dlp untuk LavaSrc.
#
# **Kenapa ada.** LavaSrc 4.8.3 membaca satu field saja: `thumbnail`
# (YtdlpAudioSourceManager.parseVideo, baris 196). Dalam mode `--flat-playlist`
# -- yang wajib dipakai LavaSrc karena hanya mode itu yang mengisi `url` per
# entry -- yt-dlp tidak menaruh apa pun di `thumbnail`; yang terisi adalah array
# `thumbnails[]`.
#
# Akibatnya `AudioTrackInfo.artworkUrl` bernilai null, dan LavaPlayer melempar
# NullPointerException di `DataOutputStream.writeUTF` saat meng-encode track
# (DefaultAudioPlayerManager.encodeTrack). Gejalanya di REST: `/v4/loadtracks`
# menjawab 500 dengan pesan "Cannot invoke String.length() because str is null",
# tanpa menyebut thumbnail sama sekali. Di bot: pencarian YouTube gagal total.
#
# Wrapper ini menyalin `thumbnails[0].url` ke `thumbnail` bila yang terakhir
# kosong, lalu meneruskan JSON apa adanya. Tidak ada field lain yang diubah.
#
# **Kenapa bukan customLoadArgs.** Argumen hanya bisa menambah flag; ia tidak
# bisa mengubah bentuk JSON yang keluar. Dan menghapus `--flat-playlist` bukan
# pilihan: tanpa mode flat, `url` per entry jadi null dan NPE-nya pindah ke
# `uri` -- masalah yang sama, field berbeda. Sudah diukur keduanya.
set -eu

/usr/bin/yt-dlp "$@" | /usr/bin/python3 -c '
import json
import sys


def fill_thumbnail(node):
    if isinstance(node, dict):
        if not node.get("thumbnail") and node.get("thumbnails"):
            first = node["thumbnails"][0]
            if isinstance(first, dict) and first.get("url"):
                node["thumbnail"] = first["url"]
        for value in node.values():
            fill_thumbnail(value)
    elif isinstance(node, list):
        for value in node:
            fill_thumbnail(value)


data = json.load(sys.stdin)
fill_thumbnail(data)
json.dump(data, sys.stdout)
'
