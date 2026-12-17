import type { Client } from 'discord.js';
import {
  Constants,
  Connectors,
  LoadType,
  Shoukaku,
  type NodeOption,
  type Player,
  type TrackEndEvent,
} from 'shoukaku';
import { getLogger } from '../logger/index.js';
import { getMetricsRegistry } from '../metrics/index.js';
import { processInstanceId } from '../../services/instanceId.js';
import type { GuildConfig } from '../config/index.js';
import { DEFAULT_IDLE_TIMEOUT_SEC } from '../config/types.js';
import { AttachmentStore, type AttachmentSource } from './attachments.js';
import { IdleTimer } from './idleTimer.js';
import { cycleResetOn, planAdvance, type LoopMode } from './loop.js';
import { filterParamsFor, isWithinSafeBounds, type FilterMode } from './filters.js';
import { checkLavalinkPlugins, loadExpectedPlugins } from './lavalinkPlugins.js';
import { lavalinkNodeName, summarizeLavalinkNodes, type LavalinkNodeReport } from './nodes.js';
import {
  PLAYER_OWNER_RENEW_MS,
  PlayerOwnedElsewhereError,
  type PlayerOwnership,
} from './ownership.js';
import { splitByTrackLimits } from './limits.js';
import { clampVolume } from './permissions.js';
import type { FilterOptions } from 'shoukaku';
import { buildSearchIdentifier } from './search.js';
import { foundTracks, pickTracks } from './selection.js';
import { SharedMusicState } from './sharedState.js';
import type { RandomSource } from './shuffle.js';
import { toTrackInfo, trackSource, voiceStatusText } from './track.js';
import {
  buildPlayerSnapshot,
  playerStateKey,
  PLAYER_STATE_HEARTBEAT_MS,
  PLAYER_STATE_TTL_MS,
  shouldAdvanceStalledTrack,
} from './playerState.js';
import { getKeyValueStore } from '../../services/kvStore.js';
import type {
  PlayOutcome,
  QueueSnapshot,
  SearchOutcome,
  SpotifySourceInfo,
  TrackInfo,
} from './types.js';

export interface MusicNodeOptions {
  host: string;
  port: number;
  password: string;
  name?: string;
}

export interface MusicServiceOptions {
  /** Baca konfigurasi server (volume default, idle timeout, modul aktif). */
  getConfig: (guildId: string) => Promise<GuildConfig>;
  /**
   * Semua node Lavalink; minimal satu (PRD §5.3, NFR §11).
   *
   * Dulu opsi ini satu node (`node`), jadi menambah node kedua berarti
   * mengubah kode bot — persis hal yang tidak boleh terjadi. Sekarang
   * semuanya masuk ke Shoukaku sekaligus, dan pembagian beban antar node
   * memakai `nodeResolver` bawaan Shoukaku: player baru goes ke node paling
   * sepi, dan `moveOnDisconnect` memindahkan player ke node lain saat satu
   * node mati.
   */
  nodes: MusicNodeOptions[];
  maxQueueSize: number;
  /** Batas lagu yang diingat untuk mode loop antrean. */
  maxLoopHistory?: number;
  /**
   * State musik bersama (antrean + mode loop) untuk §5.3.
   *
   * Disuntik di tes; kalau tidak diisi, memakai store kunci-nilai proses.
   */
  sharedState?: SharedMusicState;
  /**
   * Kepemilikan player di store bersama (§5.3).
   *
   * Disuntik, bukan dibuat di sini: `utils`/service tidak boleh bergantung ke
   * store secara langsung, dan tes butuh store sendiri tanpa Redis.
   */
  ownership?: PlayerOwnership;
  /**
   * Dipanggil tiap lagu selesai diputar, untuk statistik (§5.3).
   *
   * Callback, bukan dependency: modul musik tidak boleh tahu soal database,
   * dan callback yang melempar tidak boleh menjatuhkan pemutaran.
   */
  onTrackFinished?: (event: TrackFinishedEvent) => void;
  /**
   * Dipanggil saat status voice channel berubah.
   *
   * Callback, bukan panggilan REST langsung: modul musik tidak tahu soal
   * Discord REST dan tes tidak perlu jaringan. Singleton yang mengirim
   * `PUT /channels/{id}/voice-status`; kegagalan di sana tidak boleh
   * menghentikan pemutaran.
   */
  onVoiceStatus?: (event: VoiceStatusEvent) => void;
  /**
   * Penyimpanan lampiran audio. Disuntik supaya tes bisa memakai folder
   * sementara sendiri; kalau tidak diisi, dibuat di `cache/attachments`.
   */
  attachments?: AttachmentStore;
}

/** Yang dilaporkan ke `onTrackFinished`. */
export interface TrackFinishedEvent {
  guildId: string;
  title: string;
  uri: string | null;
  /** Milidetik yang benar-benar terdengar, bukan durasi lagu. */
  listenedMs: number;
}

/** Yang dilaporkan ke `onVoiceStatus`. */
export interface VoiceStatusEvent {
  guildId: string;
  channelId: string;
  /** Teks yang tampil di voice channel; `null` untuk menghapusnya. */
  status: string | null;
}

/** Batas default riwayat siklus; cukup untuk satu antrean panjang. */
const DEFAULT_MAX_LOOP_HISTORY = 100;

/**
 * Kode penutupan voice yang layak dicoba sambung ulang.
 *
 * `4006` = sesi voice tidak valid (sesi lama hilang), `4009` = sesi timeout.
 * Keduanya sementara. `4014` sengaja tidak ada di sini: itu privileged intent
 * yang tidak diminta, dan rejoin hanya akan gagal dengan kode yang sama.
 */
const RECOVERABLE_VOICE_CLOSE_CODES = new Set([4006, 4009]);

/** Jeda percobaan pertama setelah voice ditutup Discord. */
const RECONNECT_BASE_DELAY_MS = 2_000;
/** Batas jeda backoff; mode 24/7 tidak boleh menyerah, tapi juga tidak boleh berdetak tiap detik. */
const RECONNECT_MAX_DELAY_MS = 60_000;
/** Seberapa sering daftar percobaan diperiksa. */
const RECONNECT_SWEEP_MS = 1_000;

/**
 * Node cadangan kalau `nodes` kosong.
 *
 * Praktisnya tidak akan pernah dipakai — `initMusic` selalu mengisi daftar
 * node — tapi tipenya harus selalu punya arti. Tanpa ini, konfigurasi yang salah
 * akan muncul sebagai Shoukaku tanpa node sama sekali, yang tidak pernah
 * bersambung dan tidak pernah mengeluh di mana pun.
 */
const DEFAULT_NODE: MusicNodeOptions = { host: 'localhost', port: 2333, password: 'harmony' };

export interface PlayRequest {
  guildId: string;
  query: string;
  requesterId: string;
  voiceChannelId: string;
  shardId: number;
  /** true kalau peminta boleh memakai role DJ/Manage Server (batas §6.2). */
  canControl?: boolean;
}

/** Permintaan `/play file:` setelah lampirannya tersedia. */
export interface AttachmentPlayRequest {
  guildId: string;
  voiceChannelId: string;
  shardId: number;
  requesterId: string;
  canControl?: boolean;
  /** Lampiran dari Discord (URL bertanda tangan, cepat kedaluwarsa). */
  attachment: AttachmentSource;
  /** Judul yang ditampilkan; nama file di disk berupa UUID. */
  title: string;
  author: string;
}

/** Permintaan untuk lagu yang sudah di-resolve (dipakai `/search`). */
export interface EnqueueRequest {
  guildId: string;
  tracks: readonly TrackInfo[];
  voiceChannelId: string;
  shardId: number;
  /** true kalau peminta boleh memakai role DJ/Manage Server (batas §6.2). */
  canControl?: boolean;
  /** Metadata Spotify untuk ditampilkan di embed hasil. */
  spotify?: SpotifySourceInfo;
  playlistName?: string;
}

/**
 * Jembatan antara perintah Discord dan Lavalink (lewat shoukaku).
 *
 * Pembagian tanggung jawab:
 * - Lavalink memutar audio; `player.track` hanya berisi data base64 tanpa
 *   metadata, jadi **antrean dan lagu yang sedang diputar disimpan di sini**.
 * - Perpindahan lagu dikendalikan bot (lewat event `end`), bukan antrean
 *   internal Lavalink, supaya perilakunya bisa diprediksi dan dites.
 */
export class MusicService {
  private readonly manager: Shoukaku;
  /**
   * Konfigurasi node apa adanya, untuk mendaftarkan ulang node yang dihapus
   * Shoukaku dari `manager.nodes` setelah koneksi awalnya gagal total.
   */
  private readonly nodeConfigs: NodeOption[];
  /** Client Discord; dipakai untuk lookup shard milik guild saat rejoin voice. */
  private readonly client: Client;
  /**
   * Antrean dan mode loop per guild, disimpan di store bersama (§9.4).
   *
   * Dulu dua `Map` di kelas ini: hilang saat bot restart dan tidak terlihat
   * oleh shard lain.
   */
  private readonly state: SharedMusicState;
  /** Lampiran audio sementara yang sedang dipakai antrean. */
  private readonly attachments: AttachmentStore;
  /** Nama node yang dikonfigurasi, urut. */
  private readonly nodeNames: string[];
  private readonly currents = new Map<string, TrackInfo>();
  private readonly idleTimers = new Map<string, IdleTimer>();
  private readonly attachedPlayers = new Map<string, Player>();
  /** Filter audio aktif per server; default `off`. */
  private readonly filterModes = new Map<string, FilterMode>();
  /**
   * Lagu-lagu yang sudah diputar dalam satu siklus, urut.
   *
   * Disimpan hanya untuk mode `queue`: itulah satu-satunya cara memutar ulang
   * antrean tanpa memuat ulang dari Lavalink, karena antrean sendiri hanya
   * berisi lagu yang belum diputar. Dibatasi agar server yang antreannya terus
   * berjalan tidak menahan referensi lagu selamanya.
   */
  private readonly playedCycles = new Map<string, TrackInfo[]>();
  /** Guild yang lease kepemilikannya dipegang proses ini (§5.3). */
  private readonly ownedGuilds = new Set<string>();
  /** Timer perpanjangan lease; `undefined` sampai ada guild yang diklaim. */
  private ownershipTimer: ReturnType<typeof setInterval> | undefined;
  /**
   * Guild yang voice-nya ditutup Discord dan perlu disambung ulang.
   *
   * `handleVoiceClosed` menghapus player dan connection, tetapi mode 24/7
   * tidak boleh langsung menjaring ulang: Discord menutup sesi dengan
   * `4006`/`4009` justru saat sedang bermasalah, dan join beruntun hanya
   * menghasilkan siklus yang sama. Nilai `nextAttemptAt` adalah epoch ms.
   */
  private readonly reconnectAttempts = new Map<
    string,
    { channelId: string; attempts: number; shardId: number; nextAttemptAt: number }
  >();
  /** Timer penyambungan ulang; `undefined` sampai ada guild yang perlu dicoba. */
  private reconnectTimer: ReturnType<typeof setInterval> | undefined;
  /**
   * Guild yang belum perlu diperiksa timer snapshot:
   * `'idle'` = belum pernah memegang player, ditulis sekali saat heartbeat;
   * `'gone'` = player sudah hilang, snapshotnya sudah dihapus.
   */
  private readonly snapshotWatch = new Map<string, 'idle' | 'gone'>();
  /**
   * Terakhir posisi yang dilihat watchdog per guild.
   *
   * Lavalink kadang berhenti tepat sebelum akhir tanpa `TrackEndEvent`
   * maupun `TrackStuckEvent` (terukur: 301.620/303.000 ms, posisi membeku,
   * event tak pernah tiba). Tanpa ini antrean tidak pernah maju dan
   * dashboard selamanya menampilkan lagu yang sama. Diisi di heartbeat
   * snapshot yang sudah ada supaya tidak perlu timer baru.
   */
  private readonly stalledPositions = new Map<
    string,
    { positionMs: number; since: number; encoded: string }
  >();
  /** Timer snapshot; `undefined` sampai ada guild yang perlu dipantau. */
  private playerStateTimer: ReturnType<typeof setInterval> | undefined;

  constructor(client: Client, private readonly options: MusicServiceOptions) {
    this.client = client;
    const nodes = options.nodes.length > 0 ? options.nodes : [DEFAULT_NODE];
    this.nodeConfigs = nodes.map((node) => ({
      name: node.name ?? lavalinkNodeName(node),
      url: `${node.host}:${node.port}`,
      auth: node.password,
      secure: false,
    }));
    this.nodeNames = this.nodeConfigs.map((config) => config.name);

    this.manager = new Shoukaku(
      new Connectors.DiscordJS(client),
      this.nodeConfigs,
      {
        // Pindahkan player ke node lain kalau node mati, dan coba sambung ulang.
        moveOnDisconnect: true,
        reconnectTries: 10,
        reconnectInterval: 10,
        restTimeout: 20,
        userAgent: 'HarmonyBot/0.1.0 (+https://github.com/)',
      },
    );

    this.state = options.sharedState ?? new SharedMusicState({ capacity: options.maxQueueSize });

    this.attachments =
      options.attachments ?? new AttachmentStore({ dir: 'cache/attachments' });
    // Sapuan hanya dijalankan untuk store yang disuntik dari startup, supaya
    // tes yang membuat service tanpa lampiran tidak menyentuh folder nyata.
    if (options.attachments) this.attachments.startSweeper();

    this.attachManagerLogging();
  }

  /** true kalau ada node Lavalink yang siap dipakai. */
  get isConnected(): boolean {
    return this.manager.getIdealNode() !== undefined;
  }

  /**
   * Berapa node Lavalink yang dikonfigurasi.
   *
   * Dihitung dari daftar yang kita kirim, bukan dari `manager.nodes`:
   * Shoukaku baru mendaftarkan node ketika klien Discord siap, jadi sebelum
   * login peta itu kosong dan melaporkan nol padahal operator sudah menulis
   * lima node.
   */
  get nodeCount(): number {
    return this.nodeNames.length;
  }

  /**
   * Status tiap node untuk log dan `/health`.
   *
   * Jumlah player diambil dari laporan `/stats` node itu, jadi 0 sebelum
   * laporan pertama masuk — bukan bukti node itu kosong.
   */
  nodeReport(): LavalinkNodeReport {
    const live = new Map(
      [...this.manager.nodes.values()].map((node) => [node.name, node] as const),
    );

    return summarizeLavalinkNodes(
      this.nodeNames.map((name) => {
        const node = live.get(name);

        return {
          name,
          connected: node?.state === Constants.State.CONNECTED,
          players: node?.stats?.players ?? 0,
        };
      }),
    );
  }

  /**
   * Ukur latensi ke node Lavalink (ms) untuk metrik §11.
   *
   * Memakai `GET /stats` yang murah — bukan mencari lagu dan bukan menyentuh
   * player — jadi angkanya benar-benar biaya jaringan ke node, bukan biaya
   * pencarian. Mengembalikan `null` kalau tidak ada node atau node gagal
   * menjawab — metrik yang hilang jauh lebih baik daripada metrik yang berisi
   * angka tebakan.
   */
  async measureLavalinkLatency(): Promise<number | null> {
    const node = this.manager.getIdealNode();
    if (!node) return null;

    const startedAt = Date.now();

    try {
      await node.rest.stats();
      return Math.max(0, Date.now() - startedAt);
    } catch (error) {
      getLogger().debug({ err: error }, 'Gagal mengukur latensi Lavalink');
      return null;
    }
  }

  /**
   * Sambungkan ulang node yang sudah menyerah, dipanggil dari probe berkala.
   *
   * Setelah koneksi tertutup, Shoukaku hanya mencoba `reconnectTries` kali lalu
   * meninggalkan node di state `DISCONNECTED` selamanya; dashboard lalu
   * melaporkan "Lavalink tidak terhubung" sampai bot di-restart manual.
   * Terukur saat recreate container Lavalink 14 Des 2026: percobaan berhenti
   * sebelum Lavalink siap, dan tidak ada percobaan lagi setelahnya.
   *
   * Hanya menyentuh node `DISCONNECTED`. `connect()` sendiri mengabaikan node
   * yang sedang `CONNECTING`/`CONNECTED`, jadi pemanggilan berulang aman.
   * Sengaja tidak di-`await`: satu percobaan bisa memakan waktu sampai batas
   * `reconnectTries`, dan pengukuran latensi tidak boleh ikut tertahan.
   */
  ensureNodesConnected(): void {
    // Shoukaku menghapus node dari `manager.nodes` begitu sesi `connect()`
    // pertamanya gagal total (event `disconnect` → `nodes.delete`). Node yang
    // hilang harus didaftarkan ulang lewat `addNode()` — bukan sekadar
    // di-`connect()`. Tanpa ini, bot yang start sebelum Lavalink siap (mis.
    // setelah reboot, saat semua container hidup bersamaan) tidak pernah
    // tersambung lagi sampai bot di-restart manual.
    //
    // Sebelum Discord siap, `manager.id` masih kosong; `addNode()` akan gagal
    // dengan "UserId missing". Connector mendaftarkan node sendiri saat
    // `clientReady`, jadi bagian ini baru dijalankan setelah itu.
    if (this.manager.id) {
      for (const config of this.nodeConfigs) {
        if (this.manager.nodes.has(config.name)) continue;
        try {
          getLogger().warn({ node: config.name }, 'Mendaftarkan ulang node Lavalink yang terhapus');
          this.manager.addNode(config);
        } catch (error) {
          getLogger().debug(
            { err: error, node: config.name },
            'Gagal mendaftarkan ulang node Lavalink',
          );
        }
      }
    }

    for (const node of this.manager.nodes.values()) {
      if (node.state !== Constants.State.DISCONNECTED) continue;
      void node.connect().catch((error: unknown) => {
        // Listener `error`/`disconnect` sudah melaporkan kegagalan ini.
        getLogger().debug({ err: error, node: node.name }, 'Gagal menyambung ulang node Lavalink');
      });
    }
  }

  /** Channel voice tempat bot berada di server ini. */
  botVoiceChannelId(guildId: string): string | null {
    return this.manager.connections.get(guildId)?.channelId ?? null;
  }

  /**
   * true kalau bot benar-benar memegang sesi voice hidup di channel itu.
   *
   * `botVoiceChannelId()` hanya membaca `channelId` cache. Setelah Discord
   * menutup sesi (`4006`), entry bisa tertinggal dengan `channelId` lama
   * sebelum dibersihkan, dan keputusan berbasis channel saja akan melaporkan
   * "sudah tersambung" untuk koneksi yang sudah mati. State koneksi Shoukaku
   * adalah satu-satunya penanda yang diperbarui saat socket benar-benar
   * tersambung — `CONNECTED`.
   */
  hasLiveSession(guildId: string, channelId?: string): boolean {
    const connection = this.manager.connections.get(guildId);
    if (!connection) return false;
    // `State.CONNECTED` dari Shoukaku. Konstanta dibaca dari enum runtime
    // supaya tidak bergantung pada nama angka yang tidak didokumentasikan.
    if (connection.state !== Constants.State.CONNECTED) return false;
    // Channel kosong berarti tidak ada tujuan audio, apa pun state-nya.
    // Shoukaku menurunkan state saat menerima VOICE_STATE_UPDATE dengan
    // channel_id null, tetapi close code `4006` bisa datang lebih dulu dan
    // meninggalkan kombinasi "CONNECTED + channelId null".
    if (connection.channelId === null) return false;
    if (channelId !== undefined && connection.channelId !== channelId) return false;

    return true;
  }

  isPlaying(guildId: string): boolean {
    return this.currents.has(guildId);
  }

  /** Cari lagu ke Lavalink. Tidak melempar: semua kegagalan jadi hasil terstruktur. */
  async resolve(query: string, source: 'youtube' | 'soundcloud' = 'youtube'): Promise<SearchOutcome> {
    return this.loadIdentifier(buildSearchIdentifier(query, source));
  }

  /**
   * Resolve identifier apa adanya, tanpa diubah jadi pencarian.
   *
   * Dipakai lampiran: identifier-nya path file yang dibaca sumber `local`
   * Lavalink, dan menambahkan `ytsearch:` akan mengubahnya jadi kata kunci.
   */
  async resolveLocal(path: string): Promise<SearchOutcome> {
    return this.loadIdentifier(path);
  }

  private async loadIdentifier(identifier: string): Promise<SearchOutcome> {
    const node = this.manager.getIdealNode();
    if (!node) return { kind: 'unavailable' };

    try {
      const result = await node.rest.resolve(identifier);
      if (!result) return { kind: 'empty' };

      switch (result.loadType) {
        case LoadType.TRACK:
          return foundTracks([result.data]);
        case LoadType.PLAYLIST:
          return foundTracks(result.data.tracks, result.data.info.name);
        case LoadType.SEARCH:
          return foundTracks(result.data);
        case LoadType.EMPTY:
          return { kind: 'empty' };
        case LoadType.ERROR:
          return { kind: 'error', message: result.data.message };
        default:
          return { kind: 'empty' };
      }
    } catch (error) {
      getLogger().error({ err: error, identifier }, 'Pencarian ke Lavalink gagal');
      return { kind: 'unavailable' };
    }
  }

  /** Alur `/play`: cari → join voice → putar atau antrekan. */
  async play(request: PlayRequest): Promise<PlayOutcome> {
    const { guildId, query, requesterId } = request;

    const found = await this.resolve(query);
    if (found.kind === 'empty') return { kind: 'empty' };
    if (found.kind === 'error') return { kind: 'error', message: found.message };
    if (found.kind === 'unavailable') return { kind: 'unavailable' };

    // `/play` menambahkan TEPAT SATU lagu: hasil terbaik (PRD US-01 —
    // "memutar hasil terbaik"). `ytsearch:` kembali dengan ±25 hasil, dan URL
    // YouTube yang memuat `&list=` (radio/mix) kembali sebagai playlist;
    // memasukkan semuanya membuat `/play` memutar banyak lagu berturut-turut.
    // Aturannya sendiri tinggal di `selection.ts` supaya `/search` dan
    // `/playlist add` tidak menulis ulang jawaban yang berbeda untuk pertanyaan
    // yang sama — `resolve()` tetap tidak dipotong, karena pemanggil lain butuh
    // daftar penuhnya.
    const [best] = pickTracks(found, 'single', query);
    if (!best) return { kind: 'empty' };

    return this.enqueue({
      guildId,
      tracks: [toTrackInfo(best, requesterId)],
      voiceChannelId: request.voiceChannelId,
      shardId: request.shardId,
      canControl: request.canControl,
      // playlistName tidak diteruskan: hasilnya kini selalu satu lagu dan
      // judul embednya judul lagu itu sendiri (US-01), bukan nama playlist.
    });
  }

  /**
   * Putar lampiran audio yang diunggah member.
   *
   * File diunduh dulu ke folder bersama bot–Lavalink, lalu di-resolve sebagai
   * path biasa (sumber `local`), supaya antrean, filter, dan seek memakai jalur
   * yang sama dengan lagu lain. File dihapus kalau lagunya ditolak atau tidak
   * bisa dimuat, dan pada `/stop`/`/disconnect`; sisanya disapu TTL.
   */
  async playAttachment(request: AttachmentPlayRequest): Promise<PlayOutcome> {
    const saved = await this.attachments.save(request.attachment);
    if (!saved.ok) return { kind: 'attachment-failed', reason: saved.reason };

    const found = await this.resolveLocal(saved.stored.lavalinkPath);

    if (found.kind === 'unavailable') {
      await this.attachments.releasePath(saved.stored.path);
      return { kind: 'unavailable' };
    }

    if (found.kind === 'error') {
      await this.attachments.releasePath(saved.stored.path);
      return { kind: 'error', message: found.message };
    }

    const [best] = pickTracks(found, 'single', saved.stored.lavalinkPath);
    if (!best) {
      await this.attachments.releasePath(saved.stored.path);
      return { kind: 'attachment-failed', reason: 'unsupported' };
    }

    const outcome = await this.enqueue({
      guildId: request.guildId,
      voiceChannelId: request.voiceChannelId,
      shardId: request.shardId,
      canControl: request.canControl,
      tracks: [
        {
          ...toTrackInfo(best, request.requesterId),
          title: request.title,
          author: request.author,
          // Lavalink mengisi `uri` dengan path file di disk. Embed hanya mau
          // URL http(s) — path seperti itu ditolak Discord dan membuat balasan
          // gagal terkirim walaupun lagunya sudah diputar.
          uri: null,
        },
      ],
    });

    if (outcome.kind === 'added') {
      for (const track of outcome.tracks) {
        this.attachments.register(track.encoded, saved.stored.path);
      }
    } else {
      await this.attachments.releasePath(saved.stored.path);
    }

    return outcome;
  }

  /**
   * Masukkan lagu yang **sudah di-resolve** ke antrean atau ke pemutaran.
   *
   * Dipisah dari `play` karena `/search` sudah punya track-nya di tangan
   * (hasil select menu), jadi tidak perlu memanggil Lavalink sekali lagi.
   */
  async enqueue(request: EnqueueRequest): Promise<PlayOutcome> {
    const { guildId, voiceChannelId, shardId, playlistName } = request;
    if (request.tracks.length === 0) return { kind: 'empty' };

    // Batas §6.2: 6 jam untuk semua orang, dan lagu panjang hanya untuk DJ.
    // Penolakan dihitung SEBELUM player dibuat supaya request yang memang tidak
    // boleh diputar tidak pernah sempat menghubungkan bot ke voice channel.
    const split = splitByTrackLimits(request.tracks, { canControl: request.canControl ?? false });
    const tracks = split.accepted;

    if (tracks.length === 0) {
      return split.tooLong.length > 0
        ? { kind: 'rejected', reason: 'too-long', count: split.tooLong.length }
        : { kind: 'rejected', reason: 'needs-control', count: split.needsControl.length };
    }

    const rejected = {
      rejectedTooLong: split.tooLong.length,
      rejectedNeedsControl: split.needsControl.length,
    };

    const player = await this.ensurePlayer(guildId, voiceChannelId, shardId);
    const config = await this.options.getConfig(guildId);

    // Sesi pemutaran ini dimulai ulang: timer idle yang dijadwalkan untuk
    // kondisi lama (antrean habis) tidak boleh menyala di tengah lagu baru.
    this.idleTimers.get(guildId)?.cancel();

    // Bagian di bawah memutuskan "lagu ini yang pertama atau masuk antrean"
    // dari `currents`, lalu menunggu store dan Lavalink. Tanpa kunci, dua
    // permintaan bersamaan sama-sama memutarkan lagu pertama.
    return this.withGuildLock(guildId, async () => {
      if (!this.isPlaying(guildId)) {
        const [first, ...rest] = tracks;
        if (!first) return { kind: 'empty' };

        const queued = await this.state.add(guildId, rest);
        await player.setGlobalVolume(clampVolume(config.defaultVolume));
        await this.applyStoredFilters(guildId, player);
        await this.startTrack(guildId, player, first);
        this.touchPlayerState(guildId);

        if (!queued.persisted) {
          // Antrean hanya hidup di proses ini: masih bisa diputar, tapi
          // pending-nya akan hilang kalau proses lain membaca keadaan lama.
          getLogger().warn({ guildId }, 'Sisa antrean tidak tersimpan ke store bersama');
        }

        return {
          kind: 'added',
          tracks: [first, ...queued.accepted],
          started: true,
          position: queued.size,
          skipped: queued.skipped,
          ...rejected,
          spotify: request.spotify,
          playlistName,
        };
      }

      const queued = await this.state.add(guildId, tracks);
      if (queued.accepted.length === 0) return { kind: 'queue-full' };
      this.touchPlayerState(guildId);

      return {
        kind: 'added',
        tracks: queued.accepted,
        started: false,
        position: queued.size,
        skipped: queued.skipped,
        ...rejected,
        spotify: request.spotify,
        playlistName,
      };
    });
  }

  /** Lewati lagu sekarang; kalau antrean habis, pemutaran dihentikan. */
  async skip(guildId: string): Promise<{ skipped: TrackInfo | null; next: TrackInfo | null }> {
    return this.withGuildLock(guildId, async () => {
      const skipped = this.currents.get(guildId) ?? null;
      const player = this.manager.players.get(guildId);
      if (!player) return { skipped, next: null };

      // `/skip` selalu benar-benar melewati: kalau mode `track` ikut dipatuhi di
      // sini, tombol skip jadi tidak melakukan apa pun, dan itu bukan yang biasa
      // orang maksudkan saat menekan tombol.
      const next = await this.advanceToNext(guildId, player, skipped, { respectTrackLoop: false });

      // Mode `queue` menyimpan lagu yang selesai untuk diputar lagi di siklus
      // berikutnya, jadi filenya harus tetap ada. Di mode lain lagu yang dilewati
      // tidak akan kembali.
      if (skipped && this.loopMode(guildId) !== 'queue') {
        await this.attachments.release([skipped.encoded]);
      }

      if (!next) {
        await player.stopTrack().catch(() => undefined);
        await this.scheduleIdleDisconnect(guildId);
      }

      this.touchPlayerState(guildId);
      return { skipped, next };
    });
  }

  async setPaused(guildId: string, paused: boolean): Promise<boolean> {
    const player = this.manager.players.get(guildId);
    if (!player) return false;

    await player.setPaused(paused);
    this.touchPlayerState(guildId);
    return true;
  }

  /** Mode loop server ini; default `off`. */
  loopMode(guildId: string): LoopMode {
    return this.state.loopMode(guildId);
  }

  /**
   * Ubah mode loop server ini.
   *
   * Memindahkan `track` → `queue` (atau sebaliknya) mempertahankan riwayat
   * siklus: orang yang baru menyalakan loop antrean di tengah lagu kelima tetap
   * mendapat seluruh siklus, bukan cuma lagu yang tersisa.
   */
  async setLoopMode(guildId: string, mode: LoopMode): Promise<LoopMode> {
    const previous = await this.state.setLoopMode(guildId, mode);

    if (cycleResetOn(mode, previous) === 'clear') {
      this.playedCycles.delete(guildId);
    }

    this.touchPlayerState(guildId);
    return previous;
  }

  /** Mode filter server ini; default `off`. */
  filterMode(guildId: string): FilterMode {
    return this.filterModes.get(guildId) ?? 'off';
  }

  /**
   * Ubah filter audio server ini.
   *
   * Filter adalah milik player Lavalink, bukan antrean: ia menempel sampai
   * diubah atau player dihancurkan. Kalau player belum ada, mode hanya
   * disimpan dan diterapkan saat pemutaran dimulai (applyStoredFilters) —
   * jadi `/filter` sebelum `/play` pertama tidak boleh dilaporkan gagal.
   */
  async setFilterMode(
    guildId: string,
    mode: FilterMode,
  ): Promise<{ previous: FilterMode; applied: boolean }> {
    const previous = this.filterMode(guildId);
    this.filterModes.set(guildId, mode);

    const player = this.manager.players.get(guildId);
    if (!player) return { previous, applied: false };

    await player.setFilters(filterParamsFor(mode) as FilterOptions);
    return { previous, applied: true };
  }

  /** Terapkan filter yang tersimpan ke player yang baru dibuat (best-effort). */
  private async applyStoredFilters(guildId: string, player: Player): Promise<void> {
    const mode = this.filterMode(guildId);
    if (mode === 'off') return;

    const params = filterParamsFor(mode);
    if (!isWithinSafeBounds(params)) {
      getLogger().warn({ guildId, mode }, 'Parameter filter di luar batas aman — dilewati');
      return;
    }

    await player.setFilters(params as FilterOptions).catch((error: unknown) => {
      getLogger().warn({ err: error, guildId, mode }, 'Gagal menerapkan filter tersimpan');
    });
  }

  /** Atur volume player; nilai dibatasi ke rentang yang diterima Discord. */
  async setVolume(guildId: string, level: number): Promise<number> {
    const player = this.manager.players.get(guildId);
    const volume = clampVolume(level);
    if (!player) return volume;

    await player.setGlobalVolume(volume);
    this.touchPlayerState(guildId);
    return volume;
  }

  /** Lompat ke posisi tertentu (ms) pada lagu yang sedang diputar. */
  async seek(guildId: string, positionMs: number): Promise<boolean> {
    const player = this.manager.players.get(guildId);
    if (!player) return false;

    await player.seekTo(Math.max(Math.trunc(positionMs), 0));
    return true;
  }

  /** Acak antrean; mengembalikan jumlah lagu yang diacak. */
  async shuffle(guildId: string, random: RandomSource = Math.random): Promise<number> {
    return this.state.shuffle(guildId, random);
  }

  /** Hapus satu lagu dari antrean; undefined kalau posisinya di luar jangkauan. */
  async removeFromQueue(guildId: string, position: number): Promise<TrackInfo | undefined> {
    const removed = await this.state.remove(guildId, position);
    if (removed) await this.attachments.release([removed.encoded]);
    return removed;
  }

  /** Pindahkan satu lagu dalam antrean; null kalau salah satu posisi salah. */
  async moveInQueue(guildId: string, from: number, to: number): Promise<TrackInfo | null> {
    return this.state.move(guildId, from, to);
  }

  /** Hentikan pemutaran dan bersihkan antrean (bot tetap di voice channel). */
  async stop(guildId: string): Promise<TrackInfo | null> {
    return this.withGuildLock(guildId, async () => {
      const stopped = this.currents.get(guildId) ?? null;
      const player = this.manager.players.get(guildId);

      // Lagu yang tersisa dibaca sambil dikosongkan: file lampirannya harus ikut
      // dilepas, dan setelah queue.clear() daftar itu sudah tidak bisa dibaca.
      const queued = await this.state.mutateQueue(guildId, (queue) => {
        const remaining = queue.toArray();
        queue.clear();
        return remaining;
      });
      this.currents.delete(guildId);
      // Siklus ikut dibuang: setelah `/stop` tidak ada lagi lagu yang diputar dalam
      // siklus ini, dan memegangnya hanya menahan referensi tanpa guna. Filenya
      // tetap harus dilepas; di mode `queue` lagu siklus hanya dirujuk dari sini.
      const cycle = this.playedCycles.get(guildId) ?? [];
      this.playedCycles.delete(guildId);

      if (player) await player.stopTrack().catch(() => undefined);
      this.publishVoiceStatus(guildId, null);
      await this.scheduleIdleDisconnect(guildId);
      await this.attachments.release(
        [...queued, ...(stopped ? [stopped] : []), ...cycle].map((track) => track.encoded),
      );

      this.touchPlayerState(guildId);
      return stopped;
    });
  }

  /** Keluar dari voice channel dan bersihkan seluruh state server ini. */
  async disconnect(guildId: string): Promise<void> {
    return this.withGuildLock(guildId, async () => {
      // Hapus status sebelum koneksi dilepas; setelah leave, channelId sudah
      // tidak bisa dibaca.
      this.publishVoiceStatus(guildId, null);
      await this.resetGuildState(guildId, true);

      if (this.manager.players.has(guildId) || this.manager.connections.has(guildId)) {
        await this.manager.leaveVoiceChannel(guildId).catch((error: unknown) => {
          getLogger().warn({ err: error, guildId }, 'Gagal keluar dari voice channel');
        });
      }

      // Player sudah tidak ada, jadi lease juga dilepas: guild ini boleh
      // diambil proses lain tanpa menunggu TTL lima menit.
      await this.releasePlayerOwnership(guildId);
    });
  }

  /**
   * Sambung bot ke channel 24/7 tanpa memulai pemutaran apa pun.
   *
   * Satu pintu masuk yang sama dengan `/play` (lewat `ensurePlayer`) supaya
   * volume default, filter, dan pembersihan player tetap memakai jalur yang sudah
   * diuji. Volume tetap dipasang di sini: player yang baru dibuat punya volume
   * Lavalink, bukan nilai `/config`, jadi tanpa ini `/config set volume:40`
   * akan diabaikan sampai ada lagu pertama.
   */
  async joinStayChannel(guildId: string, channelId: string, shardId: number): Promise<void> {
    const player = await this.ensurePlayer(guildId, channelId, shardId);

    // Berhasil join berarti percobaan sebelumnya tidak perlu diteruskan.
    this.reconnectAttempts.delete(guildId);
    if (this.reconnectAttempts.size === 0) this.stopReconnectTimer();

    let volume = 100;
    try {
      volume = clampVolume((await this.options.getConfig(guildId)).defaultVolume);
    } catch (error) {
      getLogger().warn(
        { err: error, guildId },
        'Gagal membaca volume default untuk mode 24/7 — memakai 100',
      );
    }

    // Kegagalan set volume bukan kegagalan menyambung: bot sudah di channel,
    // dan mencoba lagi pada sapuan berikutnya cukup.
    await player.setGlobalVolume(volume).catch((error: unknown) => {
      getLogger().warn({ err: error, guildId }, 'Gagal memasang volume pada mode 24/7');
    });
  }

  /**
   * Batalkan hitungan mundur keluar otomatis.
   *
   * Dipakai perintah `/247 join`: kalau antrean sudah habis dan timer idle
   * sedang berjalan, menyalakan mode 24/7 harus langsung membatalkan timer
   * itu — kalau tidak, bot tetap keluar dan baru kembali lagi setelah sapuan
   * job berikutnya.
   */
  cancelIdleDisconnect(guildId: string): void {
    this.idleTimers.get(guildId)?.cancel();
  }

  /** Ringkasan untuk `/queue` dan `/nowplaying`. */
  async snapshot(guildId: string): Promise<QueueSnapshot> {
    const player = this.manager.players.get(guildId);
    // Selalu baca dari store lebih dulu: snapshot adalah tempat `/queue` melihat
    // antrean, jadi di sinilah state bersama harus masuk.
    await this.state.refresh(guildId);
    let volume = player?.volume ?? 100;

    if (!player) {
      try {
        volume = clampVolume((await this.options.getConfig(guildId)).defaultVolume);
      } catch {
        // Database tidak bisa dihubungi — volume default dipakai apa adanya.
      }
    }

    return {
      guildId,
      current: this.currents.get(guildId) ?? null,
      upcoming: this.state.tracks(guildId),
      upcomingDurationMs: this.state.upcomingDurationMs(guildId),
      paused: player?.paused ?? false,
      positionMs: player?.position ?? 0,
      volume,
      idleRemainingMs: this.idleTimers.get(guildId)?.remainingMs ?? null,
      loopMode: this.loopMode(guildId),
      filterMode: this.filterMode(guildId),
    };
  }

  /** Dipanggil saat bot dimatikan: batalkan timer dan keluar dari semua voice channel. */
  async shutdown(): Promise<void> {
    this.attachments.stopSweeper();
    for (const timer of this.idleTimers.values()) timer.cancel();
    this.idleTimers.clear();
    if (this.playerStateTimer) clearInterval(this.playerStateTimer);
    this.playerStateTimer = undefined;
    this.stopReconnectTimer();
    this.reconnectAttempts.clear();

    // Lease dan snapshot harus dilepas sebelum store ditutup: tanpa ini guild
    // yang ditinggal tetap terkunci sampai TTL lima menit, dan dashboard
    // menampilkan pemutar yang sudah mati sampai TTL snapshot habis.
    const owned = [...this.ownedGuilds];
    for (const guildId of owned) {
      this.snapshotWatch.set(guildId, 'gone');
      await this.writeSnapshot(guildId).catch(() => undefined);
    }

    this.state.forgetAll();

    const guildIds = [...this.manager.connections.keys()];
    await Promise.allSettled(guildIds.map((guildId) => this.manager.leaveVoiceChannel(guildId)));

    for (const guildId of owned) {
      this.ownedGuilds.delete(guildId);
      await this.options.ownership?.release(guildId).catch(() => undefined);
      await getKeyValueStore().delete(playerStateKey(guildId)).catch(() => undefined);
    }

    if (this.ownershipTimer) {
      clearInterval(this.ownershipTimer);
      this.ownershipTimer = undefined;
    }
    this.attachedPlayers.clear();
    this.filterModes.clear();
    this.playedCycles.clear();
  }

  private attachManagerLogging(): void {
    const logger = getLogger();

    this.manager.on('ready', (name) => {
      logger.info(
        { node: name, configured: this.nodeNames.length, connected: this.nodeReport().connected },
        'Node Lavalink terhubung',
      );
      // Pemeriksaan menyusul, bukan menghambat log di atas: node yang sudah
      // tersambung tetap bisa dipakai walau pemeriksaan ini gagal.
      void this.verifyNodePlugins(name);
    });
    this.manager.on('error', (name, error) =>
      logger.error({ err: error, node: name }, 'Error pada node Lavalink'),
    );
    this.manager.on('close', (name, code, reason) =>
      logger.warn({ node: name, code, reason }, 'Koneksi node Lavalink ditutup'),
    );
    this.manager.on('disconnect', (name, players) =>
      logger.warn({ node: name, players }, 'Node Lavalink terputus — menyambung ulang'),
    );
  }

  /**
   * Bandingkan plugin yang dimuat node dengan `lavalink/application.yml`.
   *
   * Kenapa perlu: log dan angka dari Lavalink hanya berguna kalau prosesnya
   * memuat config yang sekarang ada di repo. Kasus yang pernah terjadi —
   * config sudah minta 1.18.2 sementara proses yang hidup masih memuat
   * 1.18.1 — baru ketahuan setelah satu putaran diagnosis terbuang. Node
   * melaporkan plugin yang dimuatnya lewat `/v4/info`, jadi selisih itu bisa
   * disebut bot sendiri tepat saat node tersambung.
   *
   * Batasnya: hanya versi plugin yang bisa diperiksa dari luar. Daftar klien
   * di dalam plugin tidak diekspos rute mana pun, jadi itu diverifikasi
   * lewat `node tools/yts-probe.mjs` (bagian `dipakai=`).
   *
   * Tidak pernah melempar dan tidak menghalangi: config yang tidak terbaca
   * (image Docker tidak memuat folder `lavalink/`) atau node yang tidak
   * menjawab hanya masuk log `debug`, lalu bot lanjut seperti biasa.
   */
  private async verifyNodePlugins(nodeName: string): Promise<void> {
    const logger = getLogger();

    try {
      const expectations = await loadExpectedPlugins();
      if (expectations.kind !== 'ok') {
        logger.debug(
          { node: nodeName, reason: expectations.reason },
          'Pemeriksaan plugin Lavalink dilewati',
        );
        return;
      }

      const node = this.manager.nodes.get(nodeName);
      if (!node) return;

      const info = node.info ?? (await node.rest.getLavalinkInfo());
      if (!info) {
        logger.debug({ node: nodeName }, 'Node Lavalink tidak melaporkan daftar plugin');
        return;
      }

      const check = checkLavalinkPlugins(expectations.plugins, info.plugins ?? []);
      if (!check.warning) {
        logger.debug(
          { node: nodeName, plugins: info.plugins ?? [] },
          'Plugin Lavalink cocok dengan application.yml',
        );
        return;
      }

      logger.warn(
        { node: nodeName, selisih: check.mismatches, dimuat: info.plugins ?? [] },
        check.warning,
      );
    } catch (error) {
      logger.debug({ err: error, node: nodeName }, 'Pemeriksaan plugin Lavalink gagal dijalankan');
    }
  }

  private attachPlayerLogging(player: Player): void {
    if (this.attachedPlayers.get(player.guildId) === player) return;
    this.attachedPlayers.set(player.guildId, player);

    const logger = getLogger();
    const guildId = player.guildId;

    player.on('end', (event: TrackEndEvent) => {
      // Tanpa catch, satu kegagalan playTrack di sini jadi unhandled rejection
      // dan guild berhenti maju tanpa jejak selain log proses global.
      void this.handleTrackEnd(guildId, player, event).catch((error: unknown) =>
        logger.error({ err: error, guildId }, 'Gagal memproses lagu yang selesai'),
      );
    });

    // Lavalink selalu mengirim 'end' (loadFailed) setelah exception, jadi
    // kemajuan antrean ditangani handleTrackEnd.
    player.on('exception', (event) =>
      logger.error({ guildId, exception: event.exception }, 'Lavalink gagal memutar lagu'),
    );

    player.on('stuck', (event) => {
      logger.warn({ guildId, thresholdMs: event.thresholdMs }, 'Lagu macet — dilewati');
      void this.skip(guildId).catch((error: unknown) =>
        logger.error({ err: error, guildId }, 'Gagal melewati lagu yang macet'),
      );
    });

    player.on('closed', (event) => {
      logger.warn(
        { guildId, code: event.code, reason: event.reason, at: new Date().toISOString() },
        'Koneksi voice ditutup Discord',
      );
      // Catch wajib: handleVoiceClosed sekarang juga melepas player/connection,
      // dan kegagalan di sana tidak boleh berhenti sebagai unhandled rejection.
      void this.handleVoiceClosed(guildId, event.code).catch((error: unknown) =>
        logger.error({ err: error, guildId }, 'Gagal membersihkan player setelah voice ditutup'),
      );
      getMetricsRegistry().recordVoiceClosed();
    });
  }

  private async handleTrackEnd(guildId: string, player: Player, event: TrackEndEvent): Promise<void> {
    // 'replaced' berarti kita sendiri yang memutar lagu berikutnya — jangan
    // maju dua kali.
    if (event.reason === 'replaced') return;

    // Semua jalur yang memajukan antrean lewat kunci guild yang sama: event
    // `end` yang tertunda tidak boleh memajukan bersamaan dengan `/skip`.
    await this.withGuildLock(guildId, async () => {
      if (event.reason === 'loadFailed') {
        // Log tidak boleh menghentikan kemajuan antrean: logger dengan transport
        // async (pretty tidak aktif lagi, tapi worker bisa mati) bisa melempar
        // saat di level info, dan lagu yang gagal tetap harus dilewati.
        try {
          getLogger().warn(
            {
              guildId,
              track: event.track.info.title,
              uri: event.track.info.uri ?? null,
              source: trackSource(event.track.info.uri ?? null),
            },
            'Lagu gagal dimuat — lanjut ke berikutnya',
          );
        } catch {
          // Abaikan: kegagalan log bukan kegagalan pemutaran.
        }
      }

      const finished = this.currents.get(guildId) ?? null;
      // Event yang tertunda datang setelah `/skip` atau `/stop` sudah
      // mengganti lagu: `currents` bukan lagi lagu yang dilaporkan event ini,
      // jadi memajukannya akan memotong lagu baru yang belum terdengar.
      //
      // Pengecualian `loadFailed`: Lavalink mengirim event itu untuk lagu yang
      // tidak pernah benar-benar berbunyi, dan `currents` bisa sudah berisi lagu
      // berikutnya sejak `startTrack` — membuang event-nya berarti lagu yang
      // gagal tetap dihitung sebagai yang "sedang diputar".
      const staleFinished =
        event.reason !== 'loadFailed' && finished !== null && finished.encoded !== event.track.encoded;
      if (finished === null || staleFinished) return;

      this.reportFinishedTrack(guildId, player, finished);

      // Hanya mode `off` yang tidak akan memutar lagu ini lagi: `track` langsung
      // mengulanginya dan `queue` menyimpannya untuk siklus berikutnya.
      if (this.loopMode(guildId) === 'off') {
        await this.attachments.release([finished.encoded]);
      }

      const next = await this.advanceToNext(guildId, player, finished);
      if (next) return;

      this.currents.delete(guildId);
      await player.stopTrack().catch(() => undefined);
      this.publishVoiceStatus(guildId, null);
      await this.scheduleIdleDisconnect(guildId);
    }).catch((error: unknown) => {
      getLogger().error({ err: error, guildId, reason: event.reason }, 'Gagal memajukan antrean setelah lagu berakhir');
    });
  }

  /** Laporkan lagu yang baru selesai ke pemanggil statistik (kalau ada). */
  private reportFinishedTrack(guildId: string, player: Player, finished: TrackInfo | null): void {
    const report = this.options.onTrackFinished;
    if (!report || !finished) return;

    const listenedMs = Math.min(Math.max(player.position ?? 0, 0), finished.durationMs);

    try {
      report({ guildId, title: finished.title, uri: finished.uri, listenedMs });
    } catch (error) {
      // Statistik tidak boleh jadi alasan pemutaran gagal: error di sini cuma
      // berarti satu angka yang tidak tercatat.
      getLogger().warn({ err: error, guildId }, 'Gagal melaporkan lagu selesai ke statistik');
    }
  }

  /**
   * Moves to whatever should play after `finished`; null means nothing left.
   *
   * Tiga mode loop menentukan keputusan ini:
   * - `track`: replay the same song. The one exception is `/skip`, which asks to
   *   be passed for good.
   * - `queue`: when the queue runs dry, push the songs already played in this
   *   cycle back to the back of the queue and start a new cycle.
   * - `off`: pure FIFO.
   *
   * The songs already played are pushed to the history *before* the queue is
   * checked for refilling, so the song that just ended is the first to play in
   * the new cycle — otherwise the loop would skip its opening song.
   */
  private async advanceToNext(
    guildId: string,
    player: Player,
    finished: TrackInfo | null,
    options: { respectTrackLoop?: boolean } = {},
  ): Promise<TrackInfo | null> {
    // Satu kali baca-ubah-tulis: `planAdvance` memutuskan dari antrean
    // terbaru, dan hasilnya langsung ditulis di bacaan yang sama, jadi tidak
    // ada celah di mana proses lain bisa menyisipkan lagu di antaranya.
    const { value: plan, persisted } = await this.state.mutateQueuePersisted(guildId, (queue, record) => {
      const decision = planAdvance({
        mode: record.loopMode,
        finished,
        queue: queue.toArray(),
        cycle: this.playedCycles.get(guildId) ?? [],
        respectTrackLoop: options.respectTrackLoop,
      });

      if (decision.action === 'play') {
        queue.clear();
        queue.add(decision.queue);
      }

      return decision;
    });

    if (plan.action === 'stop') {
      this.playedCycles.delete(guildId);
      return null;
    }

    if (plan.action === 'play') {
      this.rememberCycle(guildId, plan.cycle);
    }

    // Langkah ini tidak tersimpan: lagu tetap diputar (pemutaran tidak boleh
    // berhenti karena store), tapi diakui di log — dan lagu berikutnya disimpan
    // lagi ke antrean supaya guild ini tidak kehilangan trek yang belum diputar.
    if (!persisted) {
      getLogger().warn(
        { guildId, track: plan.track.title },
        'Perubahan antrean tidak tersimpan; lagu berikutnya tetap diputar dan antrean disusun ulang',
      );
      await this.state.add(guildId, [plan.track]);
    }

    await this.startTrack(guildId, player, plan.track);
    return plan.track;
  }

  /** Siklus yang sedang diputar, per guild: satu perubahan antrean pada satu waktu. */
  private readonly guildLocks = new Map<string, Promise<unknown>>();

  /**
   * Urutkan perubahan state satu guild.
   *
   * Tanpa ini, dua `/play` bersamaan sama-sama melihat `isPlaying() === false`,
   * sama-sama memanggil `playTrack`, dan lagu yang diputar belakangan menimpa
   * lagu sebelumnya lewat event `replaced` — pemanggil pertama tetap
   * dilaporkan "started" padahal lagunya tidak pernah terdengar. Jalur
   * dashboard juga menerbitkan perintah tanpa menunggu, jadi dua perintah
   * bisa tiba bersamaan.
   *
   * Antreannya rantai promise, bukan dependency baru. Kunci hanya membungkus
   * perubahan state dan pemulaan lagu, bukan pencarian ke Lavalink.
   */
  private withGuildLock<T>(guildId: string, action: () => Promise<T>): Promise<T> {
    const previous = this.guildLocks.get(guildId) ?? Promise.resolve();
    const run = previous.then(action, action);
    // Rantai tetap hidup walau satu aksi gagal: kegagalan itu milik pemanggil.
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.guildLocks.set(guildId, tail);
    void tail.then(() => {
      if (this.guildLocks.get(guildId) === tail) this.guildLocks.delete(guildId);
    });

    return run;
  }

  /**
   * Lepas guild ini dari state proses karena koneksinya ditutup Discord.
   *
   * Voice yang ditutup Discord tidak bisa dilanjutkan; hanya player dan
   * connection-nya yang harus benar-benar dilepas. Sebelum perbaikan ini,
   * `connections` tetap berisi entry dengan `channelId` lama, sehingga
   * `botVoiceChannelId()` terus melaporkan channel yang sudah mati, `planStay`
   * mengembalikan `stay`, dan `/247 join` melaporkan "sudah di sana" sambil
   * tidak ada audio. `/play` berikutnya juga menempel ke player mati itu.
   *
   * Pemulihan otomatis hanya dicoba untuk kode yang memang sementara
   * (`4006` sesi tidak valid, `4009` sesi timeout). `4014` berarti intent
   * privileged tidak diminta: menyambung ulang akan gagal dengan cara yang
   * sama, dan itu masalah konfigurasi, bukan gangguan jaringan.
   */
  private async handleVoiceClosed(guildId: string, code?: number): Promise<void> {
    await this.withGuildLock(guildId, async () => {
      getLogger().warn(
        { guildId, code: code ?? null, at: new Date().toISOString() },
        'Koneksi voice ditutup — state pemutar lokal dibersihkan',
      );
      this.publishVoiceStatus(guildId, null);

      // Channel diingat sebelum connection dilepas: setelah `leaveVoiceChannel`
      // `channelId` sudah null, dan tanpa ini tidak ada tujuan untuk rejoin.
      const previousChannelId = this.botVoiceChannelId(guildId);

      this.currents.delete(guildId);
      this.idleTimers.get(guildId)?.cancel();
      this.idleTimers.delete(guildId);
      this.attachedPlayers.delete(guildId);
      this.filterModes.delete(guildId);
      this.playedCycles.delete(guildId);
      this.snapshotWatch.set(guildId, 'gone');
      void this.writeSnapshot(guildId).catch(() => undefined);

      // Shoukaku tidak membuang entry `connections`/`players` saat socket
      // ditutup; kalau tidak dilepas di sini, guard join berikutnya menolak dan
      // `botVoiceChannelId()` tetap melaporkan channel yang sudah mati.
      if (this.manager.players.has(guildId) || this.manager.connections.has(guildId)) {
        await this.manager.leaveVoiceChannel(guildId).catch((error: unknown) => {
          getLogger().warn({ err: error, guildId }, 'Gagal melepas koneksi voice yang ditutup Discord');
        });
      }

      if (previousChannelId && code !== undefined && RECOVERABLE_VOICE_CLOSE_CODES.has(code)) {
        this.scheduleReconnect(guildId, previousChannelId, 1, this.shardIdFor(guildId));
      }
    });
  }

  /**
   * Shard yang menangani guild ini, dari cache Discord.
   *
   * `0` adalah nilai yang benar untuk bot satu shard dan nilai yang salah untuk
   * bot banyak shard. Client disimpan supaya lookup ini tidak perlu menunggu
   * parameter dari pemanggil.
   */
  private shardIdFor(guildId: string): number {
    return this.client.guilds.cache.get(guildId)?.shardId ?? 0;
  }

  /**
   * Jadwalkan satu percobaan rejoin setelah voice ditutup.
   *
   * Backoff-nya sengaja sederhana: percobaan pertama cepat (2 detik) supaya
   * gangguan sekejap tidak terlihat member, lalu berlipat dua sampai 60 detik.
   * Tidak ada batas percobaan: mode 24/7 memang berjanji tetap di sana, dan
   * `planStay` tetap bisa menolak kalau admin sudah mematikan mode atau
   * memindahkan channel selama bot terputus.
   */
  private scheduleReconnect(guildId: string, channelId: string, attempt = 1, shardId = 0): void {
    // Jeda dihitung dari nomor percobaan, bukan dari isi `reconnectAttempts`:
    // pemanggil menghapus entry sebelum mencoba, jadi membaca peta di sini
    // selalu kosong dan backoff tidak pernah memanjang.
    const attempts = Math.max(1, attempt);
    const delayMs = Math.min(RECONNECT_BASE_DELAY_MS * 2 ** (attempts - 1), RECONNECT_MAX_DELAY_MS);

    this.reconnectAttempts.set(guildId, {
      channelId,
      attempts,
      shardId,
      nextAttemptAt: Date.now() + delayMs,
    });

    if (this.reconnectTimer) return;

    this.reconnectTimer = setInterval(() => {
      void this.runReconnectSweep().catch((error: unknown) =>
        getLogger().error({ err: error }, 'Sapuan penyambungan ulang voice gagal'),
      );
    }, RECONNECT_SWEEP_MS);
    this.reconnectTimer.unref?.();
  }

  /** Periksa guild yang jatuh tempo; dipanggil timer, tidak pernah melempar keluar. */
  private async runReconnectSweep(): Promise<void> {
    if (this.reconnectAttempts.size === 0) {
      this.stopReconnectTimer();
      return;
    }

    const now = Date.now();

    for (const [guildId, pending] of [...this.reconnectAttempts]) {
      if (pending.nextAttemptAt > now) continue;

      this.reconnectAttempts.delete(guildId);

      if (!this.isConnected) {
        // Lavalink belum siap: coba lagi nanti tanpa menambah hitungan.
        this.reconnectAttempts.set(guildId, { ...pending, nextAttemptAt: now + RECONNECT_BASE_DELAY_MS });
        continue;
      }

      try {
        // Shard harus shard milik guild ini. Angka 0 dulu dipakai apa adanya dan
        // itu benar hanya untuk bot satu shard: pada `DISCORD_MAX_SHARDS > 1`,
        // voice packet dikirim lewat shard yang salah dan join gagal diam-diam.
        await this.joinStayChannel(guildId, pending.channelId, pending.shardId);
        getMetricsRegistry().recordVoiceRejoin();
        getLogger().info({ guildId, channelId: pending.channelId, attempts: pending.attempts }, 'Voice disambung ulang setelah ditutup Discord');
      } catch (error) {
        getLogger().warn(
          { err: error, guildId, channelId: pending.channelId, attempts: pending.attempts },
          'Penyambungan ulang voice gagal — dicoba lagi dengan jeda lebih panjang',
        );
        this.scheduleReconnect(guildId, pending.channelId, pending.attempts + 1, pending.shardId);
      }
    }
  }

  private stopReconnectTimer(): void {
    if (!this.reconnectTimer) return;
    clearInterval(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }

  /** Simpan riwayat siklus, dipotong agar tidak menahan lagu tanpa batas. */
  private rememberCycle(guildId: string, cycle: TrackInfo[]): void {
    if (cycle.length === 0) {
      this.playedCycles.delete(guildId);
      return;
    }

    const limit = this.options.maxLoopHistory ?? DEFAULT_MAX_LOOP_HISTORY;
    this.playedCycles.set(guildId, cycle.slice(-limit));
  }

  private async startTrack(guildId: string, player: Player, track: TrackInfo): Promise<void> {
    this.currents.set(guildId, track);
    this.idleTimerFor(guildId).cancel();

    // Segarkan umur file lampiran supaya sapuan TTL tidak menghapus file yang
    // masih diputar, termasuk saat track yang sama diulang mode loop.
    void this.attachments.touch(track.encoded);

    await player.playTrack({ track: { encoded: track.encoded } });
    this.publishVoiceStatus(guildId, voiceStatusText(track));
    this.touchPlayerState(guildId);
  }

  /**
   * Minta pemilik client memperbarui status voice channel.
   *
   * Kegagalan callback (izin hilang, REST down, rate limit) tidak boleh
   * menghentikan lagu: status adalah hiasan, playback bukan.
   */
  private publishVoiceStatus(guildId: string, status: string | null): void {
    const report = this.options.onVoiceStatus;
    if (!report) return;

    const channelId = this.botVoiceChannelId(guildId);
    if (!channelId) return;

    try {
      report({ guildId, channelId, status });
    } catch {
      // Abaikan: status voice bukan syarat pemutaran.
    }
  }

  private async ensurePlayer(guildId: string, channelId: string, shardId: number): Promise<Player> {
    // Diklaim lebih dulu, termasuk saat player sudah ada: ini yang memperpanjang
    // lease setiap ada perintah, jadi guild yang dipegang proses ini tidak
    // pernah diambil proses lain lewat jalur diam-diam.
    await this.claimPlayerOwnership(guildId);
    this.publishPlayerState(guildId);

    const existing = this.manager.players.get(guildId);
    if (existing && this.botVoiceChannelId(guildId) === channelId) return existing;

    if (existing) {
      // Player lama tapi bot tidak lagi di channel itu (koneksi basi/kicked).
      await existing.destroy().catch(() => undefined);
      await this.resetGuildState(guildId);
    }

    // Shoukaku menolak join kalau guild masih punya entry `connections`,
    // termasuk koneksi yang sudah mati (channelId null) setelah bot di-kick.
    // Entry itu tidak pernah dibuang Shoukaku sendiri, jadi lepaskan dulu.
    if (this.manager.connections.has(guildId)) {
      await this.manager.leaveVoiceChannel(guildId).catch((error: unknown) => {
        getLogger().warn({ err: error, guildId }, 'Gagal melepas koneksi voice basi');
      });
    }

    const player = await this.manager.joinVoiceChannel({
      guildId,
      channelId,
      shardId,
      deaf: true,
    });

    this.attachPlayerLogging(player);
    return player;
  }

  /**
   * Tulis snapshot pemutar untuk dashboard, lalu jadwalkan pembaruan berkala.
   *
   * Dipanggil dari jalur yang sudah memegang lease (`ensurePlayer`), jadi hanya
   * proses pemilik player yang menulis — dan itu yang membuat snapshot bisa
   * dipercaya sebagai keadaan pemutar, bukan tebakan shard lain.
   *
   * Kegagalan penulisan tidak boleh menggagalkan perintah musik: dashboard
   * adalah pengamat, bukan syarat pemutaran.
   */
  private publishPlayerState(guildId: string): void {
    this.snapshotWatch.set(guildId, 'idle');
    void this.writeSnapshot(guildId).catch((error: unknown) =>
      getLogger().debug({ err: error, guildId }, 'Snapshot pemutar gagal ditulis'),
    );
    this.startSnapshotTimer();
  }

  /**
   * Tulis snapshot setelah perubahan state yang relevan.
   *
   * Heartbeat lima detik cukup untuk posisi, tapi tidak untuk tombol: setelah
   * pause atau tambah antrean, dashboard yang polling tiap 2–3 detik bisa
   * menampilkan status lama satu putaran penuh. Penulisan ini menutup jeda itu.
   */
  private touchPlayerState(guildId: string): void {
    this.snapshotWatch.set(guildId, 'idle');
    this.startSnapshotTimer();
    void this.writeSnapshot(guildId).catch((error: unknown) =>
      getLogger().debug({ err: error, guildId }, 'Snapshot pemutar gagal diperbarui'),
    );
  }

  /** Tulis snapshot sekarang; `null` = player hilang, snapshot ikut dihapus. */
  private async writeSnapshot(guildId: string): Promise<void> {
    const store = getKeyValueStore();
    const player = this.manager.players.get(guildId);
    const current = this.currents.get(guildId) ?? null;

    if (!player || (!current && !this.manager.connections.has(guildId))) {
      this.snapshotWatch.set(guildId, 'gone');
      await store.delete(playerStateKey(guildId)).catch(() => undefined);
      return;
    }

    // Hanya pemilik lease yang boleh menulis. Tanpa cek ini, proses yang baru
    // kehilangan kepemilikan masih bisa menimpa snapshot pemilik baru selama
    // timer lamanya belum berhenti.
    const ownership = this.options.ownership;
    if (ownership?.available) {
      const owner = await ownership.ownerOf(guildId).catch(() => null);
      if (owner !== ownership.instanceId) {
        this.snapshotWatch.delete(guildId);
        return;
      }
    }

    const snapshot = buildPlayerSnapshot({
      guildId,
      owner: ownership?.instanceId ?? processInstanceId(),
      current,
      paused: player.paused ?? false,
      voiceChannelId: this.botVoiceChannelId(guildId),
      volume: player.volume ?? 100,
      loopMode: this.loopMode(guildId),
      lavalinkConnected: this.isConnected,
      positionMs: player.position ?? 0,
      queue: this.state.tracks(guildId),
    });

    await store.set(playerStateKey(guildId), JSON.stringify(snapshot), {
      ttlMs: PLAYER_STATE_TTL_MS,
    });
  }

  /**
   * Perbarui posisi semua guild yang dipantau.
   *
   * Yang dilewati bukan lagi pemilik player melainkan guild yang memang belum
   * pernah memutar apa pun (`'idle'`): player bisa hilang dan dibuat lagi oleh
   * proses lain, dan `'idle'` hanya ditulis sekali supaya guild yang tidak
   * pernah memutar musik tidak menghasilkan satu tulis Redis per detik.
   */
  private startSnapshotTimer(): void {
    if (this.playerStateTimer) return;

    this.playerStateTimer = setInterval(() => {
      for (const guildId of this.snapshotWatch.keys()) {
        if (!this.manager.players.has(guildId) && !this.manager.connections.has(guildId)) continue;

        void this.writeSnapshot(guildId).catch((error: unknown) =>
          getLogger().debug({ err: error, guildId }, 'Snapshot pemutar gagal diperbarui'),
        );
        this.checkStalledTrack(guildId);
      }
    }, PLAYER_STATE_HEARTBEAT_MS);
    this.playerStateTimer.unref?.();
  }

  /**
   * Watchdog posisi membeku.
   *
   * Lavalink kadang berhenti tepat sebelum akhir tanpa mengirim `end`
   * maupun `stuck` (terukur 301.620/303.000 ms). Heartbeat snapshot sudah
   * membaca posisi tiap 5 detik, jadi di sinilah tanpa timer baru: posisi
   * yang sama selama `STALLED_POSITION_MS` pada lagu yang sedang diputar
   * (bukan pause/live) diperlakukan persis seperti `end/finished` — lewat
   * kunci guild yang sama supaya tidak balapan dengan `/skip`.
   */
  private checkStalledTrack(guildId: string): void {
    const player = this.manager.players.get(guildId);
    const current = this.currents.get(guildId) ?? null;
    if (!player || !current || player.paused) {
      this.stalledPositions.delete(guildId);
      return;
    }

    const positionMs = player.position ?? 0;
    const now = Date.now();
    const seen = this.stalledPositions.get(guildId);

    if (!seen || seen.encoded !== current.encoded || seen.positionMs !== positionMs) {
      this.stalledPositions.set(guildId, { positionMs, since: now, encoded: current.encoded });
      return;
    }

    if (
      !shouldAdvanceStalledTrack({
        paused: player.paused ?? false,
        isStream: current.isStream,
        durationMs: current.durationMs,
        positionMs,
        stalledForMs: now - seen.since,
      })
    ) {
      return;
    }

    this.stalledPositions.delete(guildId);
    getLogger().warn(
      { guildId, track: current.title, positionMs, durationMs: current.durationMs },
      'Posisi lagu berhenti sebelum selesai — lanjut ke berikutnya',
    );
    void this.withGuildLock(guildId, async () => {
      const latest = this.currents.get(guildId) ?? null;
      if (!latest || latest.encoded !== current.encoded) return;
      this.reportFinishedTrack(guildId, player, latest);
      if (this.loopMode(guildId) === 'off') {
        await this.attachments.release([latest.encoded]);
      }
      const next = await this.advanceToNext(guildId, player, latest);
      if (next) return;
      this.currents.delete(guildId);
      await player.stopTrack().catch(() => undefined);
      this.publishVoiceStatus(guildId, null);
      await this.scheduleIdleDisconnect(guildId);
    }).catch((error: unknown) => {
      getLogger().error({ err: error, guildId }, 'Gagal memajukan antrean lagu macet');
    });
  }

  /**
   * Lepas pantauan snapshot sebuah guild (pemutaran berhenti, bot keluar).
   *
   * Snapshot di store hanya dihapus kalau memang milik proses ini. Proses lama
   * yang baru saja kehilangan lease masih bisa menjalankan jalur ini; tanpa
   * pemeriksaan owner, ia akan menghapus snapshot milik pemilik baru.
   */
  private forgetPlayerState(guildId: string): void {
    this.snapshotWatch.delete(guildId);

    const ownership = this.options.ownership;
    if (!ownership?.available) {
      void getKeyValueStore().delete(playerStateKey(guildId)).catch(() => undefined);
      return;
    }

    void ownership
      .ownerOf(guildId)
      .then((owner) => {
        if (owner === null || owner === ownership.instanceId) {
          return getKeyValueStore().delete(playerStateKey(guildId));
        }
        return undefined;
      })
      .catch(() => undefined);

    if (this.snapshotWatch.size === 0 && this.playerStateTimer) {
      clearInterval(this.playerStateTimer);
      this.playerStateTimer = undefined;
    }
  }

  /**
   * Klaim kepemilikan player guild ini sebelum apa pun menyentuhnya (§5.3).
   *
   * Melempar kalau guild sedang dipegang proses lain: diam-diam melanjutkan
   * akan menghasilkan dua proses yang menjalankan player untuk guild yang sama,
   * dan penyebabnya tidak akan terlihat dari luar.
   */
  private async claimPlayerOwnership(guildId: string): Promise<void> {
    const ownership = this.options.ownership;
    if (!ownership?.available) return;

    const claim = await ownership.claim(guildId);
    if (claim === 'foreign') {
      const ownerId = await ownership.ownerOf(guildId);
      // Lease milik proses lain adalah sinyal nyata, kecuali store-nya sendiri
      // yang sedang tidak bias menjawab. `ownerId === null` setelah `foreign`
      // hanya bisa berarti key hilang di sela pemeriksaan; percobaan ulang
      // singkat memisahkan dua keadaan itu tanpa mencuri lease pemilik baru.
      if (ownerId === null) {
        const retry = await ownership.claim(guildId);
        if (retry !== 'foreign') {
          this.ownedGuilds.add(guildId);
          this.startOwnershipHeartbeat();
          return;
        }
      }

      getLogger().warn(
        { guildId, ownerId, at: new Date().toISOString() },
        'Player guild dipegang proses lain',
      );
      getMetricsRegistry().recordPlayerContention();
      throw new PlayerOwnedElsewhereError(guildId, ownerId);
    }

    this.ownedGuilds.add(guildId);
    this.startOwnershipHeartbeat();
  }

  /**
   * Perpanjang lease yang dipegang proses ini.
   *
   * Diperpanjang karena guild bisa memegang player-nya jauh lebih lama
   * daripada TTL lease: koneksi mode 24/7 yang sama mungkin bertahan
   * berminggu-minggu.
   * Kalau ternyata proses lain sudah mengambil alih, guild dilepas dari daftar
   * lokal supaya proses ini tidak menembak owner yang bukan dirinya.
   */
  private async renewOwnership(): Promise<void> {
    const ownership = this.options.ownership;
    if (!ownership?.available || this.ownedGuilds.size === 0) return;

    for (const guildId of [...this.ownedGuilds]) {
      let claim;
      try {
        claim = await ownership.claim(guildId);
      } catch (error) {
        // Store mati sesaat bukan alasan melepas player: lease masih bisa
        // diperpanjang pada heartbeat berikutnya, dan membuang player di sini
        // membuat member kehilangan musik tanpa sebab yang terlihat.
        getLogger().warn({ err: error, guildId }, 'Perpanjangan lease player gagal — dicoba lagi');
        continue;
      }

      if (claim !== 'foreign') continue;

      this.ownedGuilds.delete(guildId);
      getLogger().warn(
        { guildId },
        'Kepemilikan player guild ini diambil proses lain — player lokal dilepas',
      );

      // Lease hilang tapi player tetap hidup berarti dua proses menyentuh guild
      // yang sama: proses ini masih memutar lagu, masih memajukan antrean
      // bersama, dan masih menulis snapshot. Itu persis yang dijaga lease.
      // Player lokal dilepas; proses pemilik baru yang melanjutkan.
      await this.teardownOrphan(guildId);
    }
  }

  /**
   * Lepas player guild yang lease-nya sudah dipegang proses lain.
   *
   * Tidak memakai `disconnect()`: antrean juga milik bersama, dan menghapusnya
   * akan mencabut antrean dari proses pemilik baru. Yang dibersihkan hanya
   * state proses ini.
   */
  private async teardownOrphan(guildId: string): Promise<void> {
    try {
      this.currents.delete(guildId);
      this.idleTimers.get(guildId)?.cancel();
      this.idleTimers.delete(guildId);
      this.attachedPlayers.delete(guildId);
      this.filterModes.delete(guildId);
      this.playedCycles.delete(guildId);
      this.snapshotWatch.set(guildId, 'gone');
      void this.writeSnapshot(guildId).catch(() => undefined);

      if (this.manager.players.has(guildId) || this.manager.connections.has(guildId)) {
        await this.manager.leaveVoiceChannel(guildId).catch((error: unknown) => {
          getLogger().warn({ err: error, guildId }, 'Gagal melepas player guild yang lease-nya hilang');
        });
      }
    } finally {
      if (this.ownedGuilds.size === 0 && this.ownershipTimer) {
        clearInterval(this.ownershipTimer);
        this.ownershipTimer = undefined;
      }
    }
  }

  /** Timer perpanjangan; `unref()` supaya tidak menahan proses saat bot berhenti. */
  private startOwnershipHeartbeat(): void {
    if (this.ownershipTimer) return;

    this.ownershipTimer = setInterval(() => {
      void this.renewOwnership();
    }, PLAYER_OWNER_RENEW_MS);
    this.ownershipTimer.unref?.();
  }

  /** Lepas lease kalau ini memang milik proses ini. */
  private async releasePlayerOwnership(guildId: string): Promise<void> {
    if (!this.ownedGuilds.delete(guildId)) return;

    await this.options.ownership?.release(guildId);

    if (this.ownedGuilds.size === 0 && this.ownershipTimer) {
      clearInterval(this.ownershipTimer);
      this.ownershipTimer = undefined;
    }
  }

  private async scheduleIdleDisconnect(guildId: string): Promise<void> {
    const logger = getLogger();
    const timer = this.idleTimerFor(guildId);

    let seconds = DEFAULT_IDLE_TIMEOUT_SEC;
    let stayChannelId: string | null = null;
    let musicModuleEnabled = true;
    try {
      const config = await this.options.getConfig(guildId);
      seconds = config.idleTimeoutSec;
      stayChannelId = config.stayChannelId;
      musicModuleEnabled = config.modules.music;
    } catch (error) {
      logger.warn({ err: error, guildId }, 'Gagal membaca idle timeout — memakai nilai default');
    }

    // Pembacaan konfigurasi menunggu; selama itu lagu baru bisa sudah mulai
    // diputar dan timer idle yang lama sudah dibatalkan. Timer baru di sini
    // akan memutus guild yang sedang berbunyi, jadi periksa ulang.
    if (this.isPlaying(guildId)) {
      timer.cancel();
      logger.debug({ guildId }, 'Ada lagu baru saat timer idle disiapkan — timer tidak dipasang');
      return;
    }

    // Mode 24/7 (PRD §5.2): configured channel = bot harus tinggal. Menjalankan
    // timer di sini akan memutus tepat fitur yang sedang dinyalakan, jadi
    // antrean kosong tidak berarti apa-apa selama mode ini aktif.
    if (musicModuleEnabled && stayChannelId !== null) {
      timer.cancel();
      logger.debug(
        { guildId, stayChannelId },
        'Antrean habis, tapi mode 24/7 aktif — bot tetap tinggal',
      );
      return;
    }

    if (seconds <= 0) {
      timer.cancel();
      return;
    }

    timer.start(seconds * 1_000);
    logger.info({ guildId, seconds }, 'Antrean habis — bot akan keluar otomatis kalau tetap sepi');
  }

  private idleTimerFor(guildId: string): IdleTimer {
    const existing = this.idleTimers.get(guildId);
    if (existing) return existing;

    const timer = new IdleTimer(() => {
      void this.handleIdle(guildId);
    });
    this.idleTimers.set(guildId, timer);

    return timer;
  }

  private async handleIdle(guildId: string): Promise<void> {
    // Timer bisa menyala setelah lagu baru dimulai (mis. hasil balapan dengan
    // `/play`). Memutus di sini akan menghapus antrean yang sedang berjalan.
    if (this.isPlaying(guildId)) {
      getLogger().debug({ guildId }, 'Timer idle menyala, tapi ada lagu yang diputar — dilewati');
      return;
    }

    getLogger().info({ guildId }, 'Tidak ada aktivitas — keluar dari voice channel');
    await this.disconnect(guildId);
  }

  private async resetGuildState(guildId: string, forgetSnapshot = false): Promise<void> {
    // Antrean dibaca sebelum dikosongkan supaya file lampiran di dalamnya ikut
    // dilepas; kalau tidak, file hanya menunggu sapuan TTL.
    await this.state.refresh(guildId);
    const cycle = this.playedCycles.get(guildId) ?? [];
    const remaining = [
      ...this.state.tracks(guildId),
      this.currents.get(guildId),
      ...cycle,
    ].filter((track): track is TrackInfo => track !== undefined);

    await this.state.reset(guildId);
    this.currents.delete(guildId);
    this.idleTimers.get(guildId)?.cancel();
    this.attachedPlayers.delete(guildId);
    if (forgetSnapshot) this.forgetPlayerState(guildId);
    this.filterModes.delete(guildId);
    this.playedCycles.delete(guildId);

    await this.attachments.release(remaining.map((track) => track.encoded));
  }
}
