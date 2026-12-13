'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { formatDuration, interpolatePosition, type MusicStateResponse } from '@/lib/musicState.js';

interface DashboardTrack {
  title: string;
  author: string;
  durationMs: number;
  uri: string | null;
  artworkUrl: string | null;
  isStream: boolean;
  metadataSource: 'spotify' | 'lavalink';
  audioSource: string | null;
}

interface PlaylistTrack {
  position: number;
  title: string;
  author: string;
  durationMs: number;
  uri: string;
}

interface Playlist {
  id: number;
  name: string;
  scope: 'personal';
  trackCount: number;
  totalDurationMs: number;
  tracks: PlaylistTrack[];
  updatedAt: string;
}

interface CommandResult {
  action: string;
  ok: boolean;
  reason?: string;
  message?: string;
  started?: boolean;
  track?: DashboardTrack;
  tracks?: DashboardTrack[];
  added?: number;
  failed?: number;
  total?: number;
}

type Source = 'youtube' | 'spotify' | 'soundcloud';
type Notice = { tone: 'ok' | 'warn' | 'error'; text: string };

const POLL_MS = 2500;

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function describeFailure(reason: string | undefined, message?: string): string {
  switch (reason) {
    case 'no-session':
      return 'Sesi berakhir. Muat ulang halaman lalu masuk lagi.';
    case 'forbidden':
      return 'Anda tidak punya akses ke server ini.';
    case 'permission-unknown':
      return 'Keanggotaan server tidak bisa diverifikasi sekarang.';
    case 'need-dj-role':
      return 'Perintah ini membutuhkan role DJ atau izin Manage Server.';
    case 'not-same-voice-channel':
      return 'Masuk ke voice channel yang sama dengan bot untuk mengontrol musik.';
    case 'no-voice':
      return 'Masuk ke voice channel dulu sebelum memutar lagu.';
    case 'player-unavailable':
      return 'Tidak ada pemutar aktif atau Lavalink sedang tidak terhubung.';
    case 'music-disabled':
      return 'Modul musik dimatikan di server ini.';
    case 'not-configured':
      return 'Kredensial Spotify belum diisi di server.';
    case 'playlist-not-found':
      return 'Playlist tidak ditemukan atau bukan milik Anda.';
    case 'empty':
      return 'Tidak ada lagu yang bisa dipakai.';
    case 'rate-limited':
      return 'Terlalu banyak permintaan. Tunggu sebentar.';
    case 'shared-store-down':
      return 'Penyimpanan bersama tidak aktif. Coba lagi setelah Redis hidup.';
    case 'timeout':
      return 'Bot tidak menjawab dalam 8 detik. Periksa apakah bot berjalan.';
    case 'not-sent':
      return 'Perintah tidak bisa dikirim ke bot.';
    case 'bad-origin':
      return 'Permintaan ditolak karena asal halaman tidak sah.';
    default:
      return message ?? 'Perintah gagal dijalankan.';
  }
}

function describeSuccess(result: CommandResult): { tone: Notice['tone']; text: string } {
  if (result.action === 'playlist') {
    const failed = result.failed ?? 0;
    return failed > 0
      ? {
          tone: 'warn',
          text: `${result.added ?? 0} lagu masuk antrean, ${failed} gagal di-resolve ulang.`,
        }
      : { tone: 'ok', text: `${result.added ?? 0} lagu masuk antrean.` };
  }

  if (result.action === 'play' || result.action === 'enqueue') {
    return {
      tone: 'ok',
      text: result.started ? 'Lagu mulai diputar.' : 'Lagu ditambahkan ke antrean.',
    };
  }

  if (result.action === 'pause') return { tone: 'ok', text: 'Pemutaran dijeda.' };
  if (result.action === 'resume') return { tone: 'ok', text: 'Pemutaran dilanjutkan.' };
  if (result.action === 'skip') return { tone: 'ok', text: 'Lagu dilewati.' };
  if (result.action === 'stop') return { tone: 'ok', text: 'Pemutaran dihentikan dan antrean dikosongkan.' };
  if (result.action === 'loop') return { tone: 'ok', text: 'Mode loop diubah.' };
  if (result.action === 'volume') return { tone: 'ok', text: 'Volume diubah.' };

  return { tone: 'ok', text: 'Perintah dijalankan.' };
}

function mergePlaylist(list: Playlist[], playlist: Playlist): Playlist[] {
  const exists = list.some((item) => item.id === playlist.id);
  const next = exists
    ? list.map((item) => (item.id === playlist.id ? playlist : item))
    : [playlist, ...list];

  return next.sort((left, right) => left.name.localeCompare(right.name));
}

export function MusicDashboard({ guildId }: { guildId: string }) {
  const [state, setState] = useState<MusicStateResponse | null>(null);
  const [stateLoading, setStateLoading] = useState(true);
  const [stateError, setStateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const [query, setQuery] = useState('');
  const [source, setSource] = useState<Source>('youtube');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<DashboardTrack[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [volumeDraft, setVolumeDraft] = useState('100');
  const [volumeDirty, setVolumeDirty] = useState(false);

  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(true);
  const [playlistsError, setPlaylistsError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [renameValue, setRenameValue] = useState('');

  const selected = useMemo(
    () => playlists.find((playlist) => playlist.id === selectedId) ?? null,
    [playlists, selectedId],
  );

  // Satu polling tidak boleh menumpuk: pada koneksi lambat, interval 2,5 detik
  // menumpuk permintaan dan jawaban lama bisa menimpa state yang lebih baru.
  const stateInFlight = useRef(false);

  const fetchState = useCallback(async () => {
    if (stateInFlight.current) return;
    stateInFlight.current = true;

    try {
      const response = await fetch(`/api/music?guildId=${guildId}`, { cache: 'no-store' });
      const data = await readJson<MusicStateResponse & { error?: string }>(response);

      if (response.status === 401) {
        setStateError('Sesi berakhir. Muat ulang halaman lalu masuk lagi.');
        return;
      }
      if (!response.ok || !data || data.error) {
        setStateError(describeFailure(data?.error, `HTTP ${response.status}`));
        return;
      }

      setState(data);
      setStateError(null);
    } catch {
      setStateError('Status pemutar tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
    } finally {
      stateInFlight.current = false;
      setStateLoading(false);
    }
  }, [guildId]);

  const fetchPlaylists = useCallback(async () => {
    try {
      const response = await fetch('/api/playlists', { cache: 'no-store' });
      const data = await readJson<{ playlists?: Playlist[]; error?: string }>(response);
      if (!response.ok || !data?.playlists) {
        setPlaylistsError(
          response.status === 401
            ? describeFailure('no-session')
            : 'Playlist personal tidak bisa dimuat sekarang.',
        );
        return;
      }

      setPlaylists(data.playlists);
      setPlaylistsError(null);
      setSelectedId((current) =>
        current && data.playlists?.some((playlist) => playlist.id === current) ? current : null,
      );
    } catch {
      setPlaylistsError('Playlist personal tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
    } finally {
      setPlaylistsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchState();
    void fetchPlaylists();

    const poll = setInterval(() => void fetchState(), POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);

    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [fetchState, fetchPlaylists]);

  useEffect(() => {
    setRenameValue(selected?.name ?? '');
  }, [selected]);

  useEffect(() => {
    if (!volumeDirty) {
      setVolumeDraft(String(state?.player?.volume ?? 100));
    }
  }, [state?.player?.volume, volumeDirty]);

  async function sendCommand(command: Record<string, unknown>): Promise<void> {
    setBusy(String(command.kind));
    setNotice(null);

    try {
      const response = await fetch(`/api/music/command?guildId=${guildId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command }),
      });
      const data = await readJson<{ ok?: boolean; result?: CommandResult; error?: string }>(response);

      if (response.status === 401) {
        setNotice({ tone: 'error', text: describeFailure('no-session') });
        return;
      }
      if (response.status === 504) {
        // Bot mungkin masih menulis hasil setelah route menyerah menunggu.
        // Muat ulang status supaya enqueue yang sebenarnya masuk tidak
        // terlihat hilang hanya karena balasan terlambat.
        void fetchState();
        setNotice({ tone: 'error', text: describeFailure('timeout') });
        return;
      }
      if (!data?.result) {
        void fetchState();
        setNotice({ tone: 'error', text: describeFailure(data?.error, `HTTP ${response.status}`) });
        return;
      }

      if (!data.result.ok) {
        setNotice({
          tone: 'error',
          text: describeFailure(data.result.reason, data.result.message),
        });
        return;
      }

      const success = describeSuccess(data.result);
      setNotice(success);
      void fetchState();
    } catch {
      setNotice({ tone: 'error', text: 'Perintah tidak terkirim. Periksa koneksi lalu coba lagi.' });
    } finally {
      setBusy(null);
    }
  }

  async function handleSearch(event: FormEvent): Promise<void> {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setSearching(true);
    setSearchError(null);
    setResults(null);
    setSelectedKeys(new Set());

    try {
      const response = await fetch(`/api/music/search?guildId=${guildId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed, source }),
      });
      const data = await readJson<{ result?: CommandResult; error?: string }>(response);

      if (data?.result) {
        if (!data.result.ok) {
          if (data.result.reason === 'empty') {
            setResults([]);
            return;
          }

          setSearchError(describeFailure(data.result.reason, data.result.message));
          return;
        }

        setResults(data.result.tracks ?? []);
        return;
      }

      if (!response.ok) {
        setSearchError(describeFailure(data?.error, `HTTP ${response.status}`));
        return;
      }
    } catch {
      setSearchError('Pencarian gagal. Periksa koneksi lalu coba lagi.');
    } finally {
      setSearching(false);
    }
  }

  function playTrack(track: DashboardTrack, mode: 'play' | 'enqueue'): void {
    const target = track.uri ?? `${track.title} ${track.author}`.trim();
    void sendCommand({ kind: mode, query: target, source: 'youtube' });
  }

  async function applyVolume(): Promise<void> {
    const level = Number(volumeDraft);
    if (!Number.isInteger(level) || level < 0 || level > 200) return;
    if (!player || isBusy) return;

    await sendCommand({ kind: 'volume', level });
    setVolumeDirty(false);
  }

  async function handleBulkPlay(): Promise<void> {
    if (!results) return;
    const tracks = results.filter((track, index) => selectedKeys.has(`${track.uri ?? track.title}-${index}`));
    if (tracks.length === 0) return;
    for (const [index, track] of tracks.entries()) {
      await sendCommand({
        kind: index === 0 ? 'play' : 'enqueue',
        query: track.uri ?? `${track.title} ${track.author}`.trim(),
        source: 'youtube',
      });
    }
    setSelectedKeys(new Set());
  }

  async function handleBulkEnqueue(): Promise<void> {
    if (!results) return;
    const tracks = results.filter((track, index) => selectedKeys.has(`${track.uri ?? track.title}-${index}`));
    for (const track of tracks) {
      await sendCommand({
        kind: 'enqueue',
        query: track.uri ?? `${track.title} ${track.author}`.trim(),
        source: 'youtube',
      });
    }
    setSelectedKeys(new Set());
  }

  async function handleBulkSave(): Promise<void> {
    if (!results || !selected) return;
    const tracks = results.filter((track, index) => selectedKeys.has(`${track.uri ?? track.title}-${index}`));
    for (const track of tracks) {
      await saveTrack(track);
    }
    setSelectedKeys(new Set());
  }

  async function createPlaylist(event: FormEvent): Promise<void> {
    event.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;

    setBusy('playlist-create');
    setNotice(null);
    try {
      const response = await fetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await readJson<{ playlist?: Playlist; message?: string; error?: string }>(response);

      if (!response.ok || !data?.playlist) {
        setNotice({ tone: 'error', text: data?.message ?? respondWith(data?.error) });
        return;
      }

      setPlaylists((current) => mergePlaylist(current, data.playlist as Playlist));
      setSelectedId(data.playlist.id);
      setNewPlaylistName('');
      setNotice({ tone: 'ok', text: `Playlist "${data.playlist.name}" dibuat.` });
    } catch {
      setNotice({ tone: 'error', text: 'Playlist tidak bisa dibuat. Periksa koneksi lalu coba lagi.' });
    } finally {
      setBusy(null);
    }
  }

  async function renamePlaylist(): Promise<void> {
    if (!selected) return;
    const name = renameValue.trim();
    if (!name || name === selected.name) return;

    setBusy('playlist-rename');
    setNotice(null);
    try {
      const response = await fetch(`/api/playlists/${selected.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await readJson<{ playlist?: Playlist; message?: string; error?: string }>(response);

      if (!response.ok || !data?.playlist) {
        setNotice({ tone: 'error', text: data?.message ?? respondWith(data?.error) });
        return;
      }

      setPlaylists((current) => mergePlaylist(current, data.playlist as Playlist));
      setNotice({ tone: 'ok', text: 'Nama playlist disimpan.' });
    } catch {
      setNotice({ tone: 'error', text: 'Nama playlist tidak bisa disimpan.' });
    } finally {
      setBusy(null);
    }
  }

  async function deletePlaylist(): Promise<void> {
    if (!selected) return;
    if (!window.confirm(`Hapus playlist "${selected.name}"? Tindakan ini tidak bisa dibatalkan.`)) {
      return;
    }

    setBusy('playlist-delete');
    setNotice(null);
    try {
      const response = await fetch(`/api/playlists/${selected.id}`, { method: 'DELETE' });
      const data = await readJson<{ ok?: boolean; message?: string; error?: string }>(response);

      if (!response.ok || !data?.ok) {
        setNotice({ tone: 'error', text: data?.message ?? respondWith(data?.error) });
        return;
      }

      setPlaylists((current) => current.filter((playlist) => playlist.id !== selected.id));
      setSelectedId(null);
      setNotice({ tone: 'ok', text: 'Playlist dihapus.' });
    } catch {
      setNotice({ tone: 'error', text: 'Playlist tidak bisa dihapus.' });
    } finally {
      setBusy(null);
    }
  }

  async function removeTrack(track: PlaylistTrack): Promise<void> {
    if (!selected) return;

    setBusy(`track-remove-${track.position}`);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/playlists/${selected.id}/tracks/${track.position}`,
        { method: 'DELETE' },
      );
      const data = await readJson<{ playlist?: Playlist; message?: string; error?: string }>(response);

      if (!response.ok || !data?.playlist) {
        setNotice({ tone: 'error', text: data?.message ?? respondWith(data?.error) });
        return;
      }

      setPlaylists((current) => mergePlaylist(current, data.playlist as Playlist));
      setNotice({ tone: 'ok', text: 'Lagu dihapus dari playlist.' });
    } catch {
      setNotice({ tone: 'error', text: 'Lagu tidak bisa dihapus.' });
    } finally {
      setBusy(null);
    }
  }

  async function moveTrack(track: PlaylistTrack, direction: -1 | 1): Promise<void> {
    if (!selected) return;
    const toPosition = track.position + direction;
    if (toPosition < 1 || toPosition > selected.tracks.length) return;

    setBusy(`track-move-${track.position}`);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/playlists/${selected.id}/tracks/${track.position}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ toPosition }),
        },
      );
      const data = await readJson<{ playlist?: Playlist; message?: string; error?: string }>(response);

      if (!response.ok || !data?.playlist) {
        setNotice({ tone: 'error', text: data?.message ?? respondWith(data?.error) });
        return;
      }

      setPlaylists((current) => mergePlaylist(current, data.playlist as Playlist));
      setNotice({ tone: 'ok', text: 'Urutan playlist disimpan.' });
    } catch {
      setNotice({ tone: 'error', text: 'Urutan playlist tidak bisa disimpan.' });
    } finally {
      setBusy(null);
    }
  }

  async function saveTrack(track: DashboardTrack): Promise<void> {
    if (!selected) {
      setNotice({ tone: 'warn', text: 'Pilih playlist personal dulu di panel kanan.' });
      return;
    }
    if (!track.uri) {
      setNotice({ tone: 'error', text: 'Lagu ini tidak punya sumber audio yang bisa disimpan.' });
      return;
    }

    setBusy('track-add');
    setNotice(null);
    try {
      const response = await fetch(`/api/playlists/${selected.id}/tracks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tracks: [track] }),
      });
      const data = await readJson<{
        playlist?: Playlist;
        added?: number;
        skippedDuplicates?: number;
        message?: string;
        error?: string;
      }>(response);

      if (!response.ok || !data?.playlist) {
        setNotice({ tone: 'error', text: data?.message ?? respondWith(data?.error) });
        return;
      }

      setPlaylists((current) => mergePlaylist(current, data.playlist as Playlist));
      setNotice({
        tone: 'ok',
        text:
          (data.added ?? 0) > 0
            ? `Lagu disimpan ke "${data.playlist.name}".`
            : 'Lagu itu sudah ada di playlist.',
      });
    } catch {
      setNotice({ tone: 'error', text: 'Lagu tidak bisa disimpan ke playlist.' });
    } finally {
      setBusy(null);
    }
  }

  async function loadPlaylist(replace = false): Promise<void> {
    if (!selected) return;
    if (replace && player) {
      await sendCommand({ kind: 'stop' });
    }

    setBusy('playlist-play');
    setNotice(null);
    try {
      const response = await fetch(`/api/playlists/${selected.id}/play`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId }),
      });
      const data = await readJson<{ result?: CommandResult; error?: string }>(response);

      if (response.status === 504) {
        setNotice({ tone: 'error', text: describeFailure('timeout') });
        return;
      }
      if (!data?.result) {
        setNotice({ tone: 'error', text: describeFailure(data?.error, `HTTP ${response.status}`) });
        return;
      }
      if (!data.result.ok) {
        setNotice({
          tone: 'error',
          text: describeFailure(data.result.reason, data.result.message),
        });
        return;
      }

      setNotice(describeSuccess(data.result));
      void fetchState();
    } catch {
      setNotice({ tone: 'error', text: 'Playlist tidak bisa dimuat ke antrean.' });
    } finally {
      setBusy(null);
    }
  }

  const player = state?.player ?? null;
  const current = player?.current ?? null;
  const queueTracks = state?.queue.tracks ?? [];
  const position = player ? interpolatePosition(player, now) : 0;
  const progress =
    current && current.durationMs > 0 && !current.isStream
      ? Math.min(100, Math.max(0, (position / current.durationMs) * 100))
      : 0;
  const isBusy = busy !== null;
  const degradedReason = state?.degraded ? describeDegraded(state.reason) : null;

  return (
    <div className={current ? 'music-page with-player' : 'music-page'}>
      <div className="music-status">
        <Badge tone={player?.lavalinkConnected ? 'ok' : 'warn'}>
          {player?.lavalinkConnected ? 'Lavalink terhubung' : 'Lavalink tidak terhubung'}
        </Badge>
        <Badge tone={player ? 'ok' : 'muted'}>{player ? player.state : 'tanpa pemutar'}</Badge>
        {player?.voiceChannelId ? <Badge tone="muted">Voice {player.voiceChannelId}</Badge> : null}
      </div>

      {notice ? (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`notice ${notice.tone === 'ok' ? 'notice-ok' : notice.tone === 'warn' ? 'notice-warn' : 'notice-bad'}`}
          style={{ marginTop: 0 }}
        >
          {notice.text}
        </div>
      ) : null}

      {stateError ? (
        <div
          role="alert"
          className="notice notice-bad"
          style={{ marginTop: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
        >
          <span>{stateError}</span>
          <button type="button" className="btn-ghost btn-sm" onClick={() => void fetchState()}>
            Coba lagi
          </button>
        </div>
      ) : null}

      {degradedReason ? (
        <div role="status" className="notice notice-warn" style={{ marginTop: 0 }}>
          Status pemutar tidak bisa dipercaya: {degradedReason}
        </div>
      ) : null}

      <section aria-labelledby="music-now-title" className="music-section">
        <div className="section-head">
          <h2 id="music-now-title" className="section-title">
            {current ? 'Sedang diputar' : 'Pemutar'}
          </h2>
          {player ? (
            <span className="section-note">
              Volume {player.volume}% · Loop {player.loopMode ?? 'off'}
            </span>
          ) : null}
        </div>

        {stateLoading && !state ? (
          <div className="music-hero" aria-busy="true" aria-live="polite">
            <div className="music-skeleton art-placeholder" />
            <div className="hero-body" style={{ display: 'grid', gap: 10 }}>
              <div className="music-skeleton" style={{ height: 32, width: '60%' }} />
              <div className="music-skeleton" style={{ height: 16, width: '35%' }} />
              <div className="music-skeleton" style={{ height: 6, width: '100%' }} />
            </div>
          </div>
        ) : current ? (
          <div className="music-hero">
            {current.artworkUrl ? (
              <img className="hero-art" src={current.artworkUrl} alt="" width={176} height={176} />
            ) : (
              <div aria-hidden className="art-placeholder">
                ♪
              </div>
            )}
            <div className="hero-body">
              <p className="eyebrow">{current.isStream ? 'Siaran langsung' : 'Sedang diputar'}</p>
              <h3 className="hero-title">{current.title}</h3>
              <p className="hero-sub">{current.author || 'Artis tidak diketahui'}</p>
              <div className="hero-meta">
                <span>{formatDuration(position)}</span>
                <span aria-hidden>/</span>
                <span>{current.isStream ? 'live' : formatDuration(current.durationMs)}</span>
              </div>
              <div
                className="progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={current.isStream ? undefined : current.durationMs}
                aria-valuenow={current.isStream ? undefined : Math.min(position, current.durationMs)}
                aria-label="Progres pemutaran"
              >
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
            </div>
          </div>
        ) : (
          <div className="panel">
            <p className="empty" style={{ color: 'var(--ink)', fontWeight: 600, marginBottom: 6 }}>
              Belum ada pemutar aktif di server ini.
            </p>
            <p className="empty">
              Cari lagu di bawah lalu tekan Putar. Bot akan bergabung ke voice channel Anda.
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="music-search-title" className="music-section">
        <div className="section-head">
          <h2 id="music-search-title" className="section-title">
            Cari dan putar
          </h2>
        </div>
        <form className="search-form" onSubmit={(event) => void handleSearch(event)}>
          <div className="field">
            <label htmlFor="music-search" className="field-label">
              Judul lagu atau URL
            </label>
            <input
              id="music-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Contoh: lofi beats atau tautan YouTube"
              maxLength={200}
            />
          </div>
          <div className="chip-row" role="group" aria-label="Sumber pencarian">
            {(['youtube', 'soundcloud', 'spotify'] as Source[]).map((item) => (
              <button
                key={item}
                type="button"
                className="chip"
                onClick={() => setSource(item)}
                aria-pressed={source === item}
              >
                {item === 'youtube' ? 'YouTube' : item === 'soundcloud' ? 'SoundCloud' : 'Spotify'}
              </button>
            ))}
          </div>
          <div className="search-row">
            <button type="submit" className="btn-pill-primary" disabled={searching || !query.trim()}>
              {searching ? 'Mencari...' : 'Cari'}
            </button>
            <span className="section-note">
              Spotify hanya metadata. Audio tetap dari sumber yang diputar Lavalink.
            </span>
          </div>
        </form>

        {searchError ? (
          <p role="alert" className="notice notice-bad" style={{ marginTop: 0 }}>
            {searchError}
          </p>
        ) : null}

        {results && results.length === 0 ? (
          <p className="empty">Tidak ada hasil. Coba kata kunci lain atau sumber lain.</p>
        ) : null}

        {results && results.length > 0 ? (
          <>
            <ul className="track-grid">
              {results.map((track, index) => {
                const key = `${track.uri ?? track.title}-${index}`;
                const checked = selectedKeys.has(key);
                return (
                  <li key={key} className="track-card">
                    <div style={{ position: 'relative' }}>
                      {track.artworkUrl ? (
                        <img className="track-card-art" src={track.artworkUrl} alt="" width={180} height={180} />
                      ) : (
                        <div aria-hidden className="art-placeholder track-card-art">
                          ♪
                        </div>
                      )}
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) => {
                          setSelectedKeys((current) => {
                            const next = new Set(current);
                            if (event.target.checked) next.add(key);
                            else next.delete(key);
                            return next;
                          });
                        }}
                        aria-label={`Pilih ${track.title}`}
                        style={{ position: 'absolute', top: 8, left: 8, width: 18, height: 18 }}
                      />
                    </div>
                    <div className="track-card-body">
                      <p className="track-card-title">{track.title}</p>
                      <p className="track-card-sub">
                        {track.author || 'Artis tidak diketahui'} · {formatDuration(track.durationMs)}
                      </p>
                      <p className="track-card-sub">{trackSourceLabel(track)}</p>
                    </div>
                    <div className="track-card-actions">
                      <button
                        type="button"
                        className="btn-pill-primary btn-sm"
                        onClick={() => playTrack(track, 'play')}
                        disabled={isBusy}
                        aria-label={`Putar ${track.title}`}
                      >
                        Putar
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => playTrack(track, 'enqueue')}
                        disabled={isBusy}
                        aria-label={`Tambahkan ${track.title} ke antrean`}
                      >
                        + Antrean
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm btn-subtle"
                        onClick={() => void saveTrack(track)}
                        disabled={isBusy || !selected}
                        aria-label={`Simpan ${track.title} ke playlist`}
                      >
                        Simpan
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {selectedKeys.size > 0 ? (
              <div className="bulk-bar">
                <span>{selectedKeys.size} dipilih</span>
                <button type="button" className="btn-ghost btn-sm" onClick={() => void handleBulkPlay()} disabled={isBusy}>
                  Putar terpilih
                </button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => void handleBulkEnqueue()} disabled={isBusy}>
                  + Antrean
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => void handleBulkSave()}
                  disabled={isBusy || !selected}
                >
                  Simpan ke playlist
                </button>
                <button type="button" className="btn-ghost btn-sm btn-subtle" onClick={() => setSelectedKeys(new Set())} disabled={isBusy}>
                  Batal
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      <section aria-labelledby="music-queue-title" className="music-section">
        <div className="section-head">
          <h2 id="music-queue-title" className="section-title">
            Antrean
          </h2>
          <span className="section-note">{queueTracks.length} lagu</span>
        </div>
        <div className="panel">
          {queueTracks.length ? (
            <ol className="track-list">
              {queueTracks.map((track, index) => (
                <li key={`${track.uri ?? track.title}-${index}`} className="track-row">
                  <span className="track-index">{index + 1}</span>
                  <div className="track-main">
                    <div className="track-name">{track.title}</div>
                    <div className="track-sub">
                      {track.author || 'Artis tidak diketahui'} · {formatDuration(track.durationMs)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="empty">Antrean kosong. Tambahkan lagu dari hasil pencarian.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="music-playlists-title" className="music-section">
        <div className="section-head">
          <h2 id="music-playlists-title" className="section-title">
            Playlist personal
          </h2>
        </div>

        <form className="search-form" onSubmit={(event) => void createPlaylist(event)}>
          <div className="field">
            <label htmlFor="playlist-name" className="field-label">
              Playlist baru
            </label>
            <input
              id="playlist-name"
              value={newPlaylistName}
              onChange={(event) => setNewPlaylistName(event.target.value)}
              placeholder="Nama playlist"
              maxLength={60}
            />
          </div>
          <div>
            <button type="submit" className="btn-ghost" disabled={isBusy || !newPlaylistName.trim()}>
              {busy === 'playlist-create' ? 'Membuat...' : 'Buat playlist'}
            </button>
          </div>
        </form>

        {playlistsError ? (
          <div
            role="alert"
            className="notice notice-bad"
            style={{ marginTop: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
          >
            <span>{playlistsError}</span>
            <button type="button" className="btn-ghost btn-sm" onClick={() => void fetchPlaylists()}>
              Coba lagi
            </button>
          </div>
        ) : null}

        {playlistsLoading ? (
          <div style={{ display: 'grid', gap: 8 }} aria-busy="true" aria-live="polite">
            {[0, 1, 2].map((item) => (
              <div key={item} className="music-skeleton" style={{ height: 56, borderRadius: 8 }} />
            ))}
          </div>
        ) : playlists.length === 0 && !playlistsError ? (
          <p className="empty">
            Belum ada playlist personal. Playlist ini bisa dibuka dari server mana pun tempat Anda
            terautentikasi.
          </p>
        ) : (
          <ul className="track-grid">
            {playlists.map((playlist) => (
              <li key={playlist.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(playlist.id)}
                  aria-pressed={playlist.id === selectedId}
                  className="track-card"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    color: 'var(--ink)',
                    font: 'inherit',
                    borderColor: playlist.id === selectedId ? 'var(--ink)' : 'transparent',
                  }}
                >
                  <span className="track-card-title">{playlist.name}</span>
                  <span className="track-card-sub">
                    {playlist.trackCount} lagu · {formatDuration(playlist.totalDurationMs)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selected ? (
          <div className="panel" style={{ display: 'grid', gap: 14 }}>
            <div className="field">
              <label htmlFor="playlist-rename" className="field-label">
                Nama playlist
              </label>
              <div className="search-row">
                <input
                  id="playlist-rename"
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  maxLength={60}
                  style={{ flex: 1, minWidth: 160 }}
                />
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => void renamePlaylist()}
                  disabled={isBusy || !renameValue.trim() || renameValue.trim() === selected.name}
                >
                  {busy === 'playlist-rename' ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </div>

            <div className="chip-row">
              <button
                type="button"
                className="btn-pill-primary"
                onClick={() => void loadPlaylist(true)}
                disabled={isBusy || selected.trackCount === 0}
              >
                {busy === 'playlist-play' || busy === 'stop' ? 'Memutar...' : 'Putar playlist'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => void loadPlaylist(false)}
                disabled={isBusy || selected.trackCount === 0}
              >
                {busy === 'playlist-play' ? 'Menambah...' : 'Tambah ke antrean'}
              </button>
              <button type="button" className="btn-ghost btn-danger" onClick={() => void deletePlaylist()} disabled={isBusy}>
                {busy === 'playlist-delete' ? 'Menghapus...' : 'Hapus playlist'}
              </button>
            </div>

            {selected.tracks.length === 0 ? (
              <p className="empty">Playlist ini kosong. Cari lagu lalu tekan Simpan.</p>
            ) : (
              <ol className="track-list">
                {selected.tracks.map((track) => (
                  <li key={`${track.position}-${track.uri}`} className="track-row">
                    <span className="track-index">{track.position}</span>
                    <div className="track-main">
                      <div className="track-name">{track.title}</div>
                      <div className="track-sub">
                        {track.author || 'Artis tidak diketahui'} · {formatDuration(track.durationMs)}
                      </div>
                    </div>
                    <div className="track-actions">
                      <button
                        type="button"
                        className="btn-ghost btn-sm btn-subtle"
                        onClick={() => void moveTrack(track, -1)}
                        disabled={isBusy || track.position === 1}
                        aria-label={`Naikkan ${track.title} ke posisi ${track.position - 1}`}
                      >
                        Naik
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm btn-subtle"
                        onClick={() => void moveTrack(track, 1)}
                        disabled={isBusy || track.position === selected.tracks.length}
                        aria-label={`Turunkan ${track.title} ke posisi ${track.position + 1}`}
                      >
                        Turun
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm btn-danger"
                        onClick={() => void removeTrack(track)}
                        disabled={isBusy}
                        aria-label={`Hapus ${track.title} dari playlist`}
                      >
                        {busy === `track-remove-${track.position}` ? 'Menghapus...' : 'Hapus'}
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : (
          <p className="empty">Pilih playlist untuk melihat isi dan memuatnya ke antrean.</p>
        )}
      </section>

      {player ? (
        <div className="player-bar" role="region" aria-label="Kontrol pemutar">
          <div className="player-track">
            {current?.artworkUrl ? (
              <img className="player-art" src={current.artworkUrl} alt="" width={56} height={56} />
            ) : (
              <div aria-hidden className="art-placeholder player-art" style={{ fontSize: 18 }}>
                ♪
              </div>
            )}
            <div className="player-info">
              <p className="player-title">{current?.title ?? 'Tidak ada lagu'}</p>
              <p className="player-artist">{current?.author || (current ? 'Artis tidak diketahui' : 'Antrean kosong')}</p>
            </div>
          </div>

          <div className="player-center">
            <div className="player-controls">
              <button
                type="button"
                className="btn-ghost btn-sm btn-subtle"
                onClick={() => void sendCommand({ kind: 'skip' })}
                disabled={!current || isBusy}
              >
                {busy === 'skip' ? '...' : 'Skip'}
              </button>
              <button
                type="button"
                className="play-btn"
                onClick={() => void sendCommand({ kind: player.state === 'paused' ? 'resume' : 'pause' })}
                disabled={!current || isBusy}
                aria-label={player.state === 'paused' ? 'Lanjutkan pemutaran' : 'Jeda pemutaran'}
              >
                {busy === 'pause' || busy === 'resume' ? '·' : player.state === 'paused' ? '▶' : '❚❚'}
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm btn-subtle"
                onClick={() => void sendCommand({ kind: 'stop' })}
                disabled={!player || isBusy}
              >
                {busy === 'stop' ? '...' : 'Stop'}
              </button>
            </div>
            <div className="player-progress">
              <span>{formatDuration(position)}</span>
              <div className="progress">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <span>{current ? (current.isStream ? 'live' : formatDuration(current.durationMs)) : '0:00'}</span>
            </div>
          </div>

          <div className="player-right">
            <button
              type="button"
              className="btn-ghost btn-sm btn-subtle"
              onClick={() =>
                void sendCommand({
                  kind: 'loop',
                  mode:
                    (player.loopMode ?? state?.queue.loopMode ?? 'off') === 'off'
                      ? 'track'
                      : (player.loopMode ?? state?.queue.loopMode ?? 'off') === 'track'
                        ? 'queue'
                        : 'off',
                })
              }
              disabled={!player || isBusy}
              aria-label="Ubah mode loop"
            >
              Loop {player.loopMode ?? state?.queue.loopMode ?? 'off'}
            </button>
            <label htmlFor="player-volume" className="field-label">
              Vol
            </label>
            <input
              id="player-volume"
              type="number"
              min={0}
              max={200}
              value={volumeDraft}
              disabled={!player || isBusy}
              onChange={(event) => {
                setVolumeDraft(event.target.value);
                setVolumeDirty(true);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void applyVolume();
                }
              }}
              aria-label="Volume pemutar"
            />
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => void applyVolume()}
              disabled={
                !player ||
                isBusy ||
                !volumeDirty ||
                !Number.isInteger(Number(volumeDraft)) ||
                Number(volumeDraft) < 0 ||
                Number(volumeDraft) > 200
              }
            >
              {busy === 'volume' ? '...' : 'Set'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function respondWith(error: string | undefined): string {
  return error === 'database-down'
    ? 'Database tidak bisa dihubungi.'
    : 'Permintaan tidak bisa diselesaikan.';
}

function describeDegraded(reason: MusicStateResponse['reason']): string {
  switch (reason) {
    case 'shared-store-down':
      return 'Redis tidak bisa dihubungi. Status pemutar dan antrean tidak tersedia.';
    case 'stale':
      return 'Snapshot terakhir sudah terlalu tua. Bot mungkin berhenti atau kehilangan koneksi.';
    case 'owner-mismatch':
      return 'Snapshot bukan milik proses yang memegang pemutar saat ini.';
    default:
      return 'Status pemutar tidak tersedia.';
  }
}

function trackSourceLabel(track: DashboardTrack): string {
  if (track.metadataSource === 'spotify') {
    return `Metadata Spotify · audio ${track.audioSource ?? 'Lavalink'}`;
  }

  return track.audioSource ? `Audio ${track.audioSource}` : 'Audio Lavalink';
}

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'muted'; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
