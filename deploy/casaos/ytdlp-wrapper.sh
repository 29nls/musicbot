#!/bin/sh
# Wrapper yt-dlp untuk LavaSrc.
#
# **Kenapa ada.** LavaSrc 4.8.3 hanya membaca field berikut dari JSON
# yt-dlp (YtdlpAudioSourceManager.parseVideo):
#   title      <- "title"
#   author     <- "uploader"
#   identifier <- "id"
#   artworkUrl <- "thumbnail"
#   uri        <- "url"
#   duration   <- "duration"
#   stream     <- "is_live"
#
# Dalam mode `--flat-playlist` -- yang wajib dipakai LavaSrc karena hanya
# mode itu yang mengisi `url` per entry -- yt-dlp tidak menaruh apa pun di
# `thumbnail`; yang terisi adalah array `thumbnails[]`. Thumbnail kosong
# sendiri tidak apa-apa: `encodeTrack` lavaplayer 2.2.6 menulis uri,
# artworkUrl, dan isrc lewat `writeNullableText` (bytecode terukur:
# op 81/90/99 di DefaultAudioPlayerManager.encodeTrack).
#
# Yang melempar NullPointerException adalah tiga field yang ditulis
# dengan `writeUTF` tanpa null check di metode yang sama:
#   title (op 26), author (op 37), identifier (op 59).
# Field itu berasal dari `title`, `uploader`, `id` per entry. Ketiganya
# tidak selalu terisi di hasil `--flat-playlist`: entry tertentu datang
# tanpa `uploader` (dan kadang tanpa `title`/`id`), dan satu entry null
# menggagalkan respons `/v4/loadtracks` untuk seluruh pencarian.
# Gejalanya di REST: 500 "Cannot invoke String.length() because str is
# null" di DefaultAudioPlayerManager.encodeTrack, tanpa menyebut field.
#
# Wrapper ini, per entry:
#   1. Mengisi `thumbnail` dari `thumbnails[0].url` bila kosong.
#   2. Mengisi `uploader` dari `channel`/`uploader_id`/`channel_id`
#      bila kosong, lalu "Unknown" bila semuanya kosong.
#   3. Mengisi `title` dari hasil parse `url`/`webpage_url` bila kosong,
#      lalu id-nya bila tetap kosong.
#   4. Membuang entry yang tetap tidak punya `id` atau `url` string:
#      entry seperti itu tidak bisa diputar LavaSrc, dan memaksanya
#      masuk hanya memindahkan NPE ke tempat lain.
# JSON lain diteruskan apa adanya. Tidak ada field lain yang diubah.
#
# **Kenapa bukan customLoadArgs.** Argumen hanya bisa menambah flag; ia
# tidak bisa mengubah bentuk JSON yang keluar. Dan menghapus
# `--flat-playlist` bukan pilihan: tanpa mode flat, `url` per entry jadi
# null dan masalah yang sama muncul di field berbeda. Sudah diukur
# keduanya.
set -eu

/usr/bin/yt-dlp "$@" | /usr/bin/python3 -c '
import json
import sys
from urllib.parse import parse_qs, urlparse


def text(value):
    return value if isinstance(value, str) and value else None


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


def id_from_url(node):
    for key in ("url", "webpage_url"):
        raw = text(node.get(key))
        if not raw:
            continue
        parsed = urlparse(raw)
        video_id = (parse_qs(parsed.query).get("v") or [None])[0]
        if video_id:
            return video_id
        parts = [part for part in parsed.path.split("/") if part]
        if parsed.netloc == "youtu.be" and parts:
            return parts[0]
    return None


def normalize_entry(node):
    if not isinstance(node, dict):
        return node
    fill_thumbnail(node)

    if not text(node.get("uploader")):
        for key in ("channel", "uploader_id", "channel_id"):
            if text(node.get(key)):
                node["uploader"] = node[key]
                break
        else:
            node["uploader"] = "Unknown"

    if not text(node.get("title")):
        node["title"] = id_from_url(node) or text(node.get("id")) or "Unknown title"

    if not text(node.get("id")):
        node["id"] = id_from_url(node)

    # URL video tunggal: `--flat-playlist` tidak mengisi `url`, hanya
    # `webpage_url`. Tanpa fallback ini entry dibuang dan wrapper mencetak
    # `null`, lalu LavaSrc melakukan switch pada `_type` null (NPE di
    # YtdlpAudioSourceManager.getItem). LavaSrc sendiri menimpa `url` dengan
    # `webpage_url` untuk `_type: video`, jadi nilainya setara.
    if not text(node.get("url")):
        node["url"] = text(node.get("webpage_url"))

    if not text(node.get("id")) or not text(node.get("url")):
        return None
    return node


def normalize(node):
    if isinstance(node, dict):
        if isinstance(node.get("entries"), list):
            kept = []
            for entry in node["entries"]:
                normalized = normalize_entry(entry)
                if normalized is not None:
                    kept.append(normalized)
            node["entries"] = kept
            return node
        return normalize_entry(node)
    return node


data = json.load(sys.stdin)
json.dump(normalize(data), sys.stdout)
'
