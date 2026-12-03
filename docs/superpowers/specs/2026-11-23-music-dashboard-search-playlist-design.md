# Music Dashboard Search & Playlist Design

Date: 2026-11-23

## Intent
Memudahkan memilih beberapa hasil pencarian dan memutar playlist penuh dengan cepat.

## Goals
- Pencarian mendukung pemilihan multi-lagu via checkbox.
- Bulk actions: Putar terpilih, Tambah ke antrean, Simpan ke playlist.
- Playlist mendukung “Putar playlist” (mengganti antrean) dan “Tambah ke antrean”.

## Non-goals
- Drag-and-drop reorder.
- Merge playlist.
- Shuffle.

## Anti-goals
- UI membingungkan antara putar satu lagu vs putar playlist.

## Approaches
- Search: checkbox per hasil + bulk action bar.
- Playlist: tombol utama “Putar playlist”, sekunder “Tambah ke antrean”; reorder tetap Naik/Turun.

## Constraints
- Jangan ubah fitur musik/playlist lama.
- Pertahankan aksesibilitas keyboard.

## Decisions
- Bulk actions muncul saat ada pilihan.
- “Putar playlist” mengganti antrean penuh.
