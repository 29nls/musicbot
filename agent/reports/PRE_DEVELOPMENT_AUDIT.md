# PRE-DEVELOPMENT AUDIT — HARMONY

Task ID: HARMONY-002
Agent: harmony-orchestrator
Objective: Establish verified baseline of the running Harmony stack before development work.
Baseline commit: `e4daeb0` (`fix/ci-lint-config`)
Audit time: 2026-12-04T07:38Z
Status: **PASS** for service state; **PASS** for Docker daemon inspection (root access
granted by the operator for this audit only).

Status vocabulary: PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is never PASS.

---

## 1. Correction notice

An earlier audit of this stack concluded "Redis 6379 and Lavalink 2333 are DOWN".
That conclusion is **withdrawn**. It was derived from host-side port inspection only.
Neither service publishes a host port in the production compose file by design, so a
closed host port was never evidence of an unavailable service.

Superseded claims:

| Old claim | Corrected finding |
|---|---|
| Redis DOWN | RUNNING, healthy, Redis 7.4.12, internal network only |
| Lavalink DOWN | RUNNING, healthy, Lavalink 4.2.2, internal network only |
| Playback verification impossible | Playback path verified end to end; see §8 |
| OAuth verification impossible | Dashboard OAuth reachable; DNS flake noted in §11 |

Methodology rule adopted from here on: a container service is never classified as
down from host port state. Classification requires container state, health status,
in-container reachability, or application-level evidence.

---

## 2. Docker daemon inspection — PASS (with a documented caveat)

`flowpa` is in group `sudo` but `sudo` is not installed on this host, and the `docker`
group has no members. The operator supplied the root password for this audit.

Commands executed as root, read-only:

- `docker ps -a`
- `docker inspect` (state, health, restart count, network)
- `docker compose ps -a`
- `docker network ls` / `docker network inspect harmony_default`
- `docker volume ls` / `docker volume inspect`
- `docker logs` (read only, `--tail` / `--timestamps`)
- `docker system df`
- `docker exec <ctr> getent hosts` and one `/ready` probe

No container was started, stopped, restarted, recreated, or removed. No volume was
deleted, pruned, or written. No image was pulled, built, or tagged. No compose file
was applied.

Persistent change: **none**. The root password was used only inside a pty helper that
read it from an environment variable; the helper was deleted after the audit, the
password appears in no file, report, or log, and no shell history entry contains it.

State-change check after the audit: container PIDs and start times are unchanged
(`be3717853168` Nov 29 06:53:46, `73d1283fe265` Nov 29 06:53:46, `59ca8fc86ec8`
Dec 2 08:21:46, `f249e332decf` Dec 2 08:22:17, `86026336b030` Nov 29 06:54:05), so no
container was restarted, recreated, or replaced. Restart counts read during the audit
were 0 for all five running containers.

Recommended follow-up, requiring explicit operator approval and **not** performed:
give agents a scoped read-only Docker path (for example a dedicated group plus a
daemon-level read-only socket proxy) instead of unrestricted `sudo`.

---

## 3. Container inventory — PASS

`docker ps -a`:

| Container | Image | State | Health | Created |
|---|---|---|---|---|
| harmony-bot | harmony-bot:local | Up 47 hours | healthy | 2026-12-02T08:21:45Z |
| harmony-lavalink | harmony-lavalink:local | Up 47 hours | healthy | 2026-12-02T08:21:43Z |
| harmony-migrate | harmony-bot:deps | Exited (0) | n/a | 2026-12-02T08:21:43Z |
| harmony-dashboard | harmony-dashboard:local | Up 5 days | healthy | 2026-11-29T06:53:46Z |
| harmony-postgres | postgres:16-alpine | Up 5 days | healthy | 2026-11-29T06:53:46Z |
| harmony-redis | redis:7-alpine | Up 5 days | healthy | 2026-11-29T06:53:46Z |

`docker inspect` per container:

| Container | State | Health | FailingStreak | RestartCount | OOMKilled | ExitCode |
|---|---|---|---|---|---|---|
| harmony-bot | running | healthy | 0 | 0 | false | 0 |
| harmony-lavalink | running | healthy | 0 | 0 | false | 0 |
| harmony-dashboard | running | healthy | 0 | 0 | false | 0 |
| harmony-postgres | running | healthy | 0 | 0 | false | 0 |
| harmony-redis | running | healthy | 0 | 0 | false | 0 |
| harmony-migrate | exited | none | n/a | 0 | false | 0 |

Health log entries for all five running containers report `exit 0` at 10 s or 30 s
intervals through 2026-12-04T07:37Z. Health is Docker's own `Health.Status`, read
directly, not inferred.

`harmony-migrate` is a one-shot Prisma `migrate deploy` container with
`restart: "no"`. Exit code 0 is its success state. **Stopped by design.**

---

## 4. Service state detail

### 4.1 Redis — RUNNING + HEALTHY, internal network only

- Image `redis:7-alpine`, command `redis-server --appendonly yes`
- `docker inspect`: state running, health healthy, restarts 0, OOM false
- Healthcheck `redis-cli ping` returns 0 on every sample
- `PING` → `+PONG`; version `7.4.12`; role `master`; `loading:0`
- `aof_enabled:1`, `aof_last_bgrewrite_status:ok`, data dir `/data`
- `connected_clients:5`; db0 keys=10
- Memory 1.29 MB used, `maxmemory 0`
- Port 6379 is **not published to the host** (compose has no `ports:` for redis);
  `docker compose ps` shows `6379/tcp` only
- Log: 7264 lines, zero `error`/`fatal`/`exception` matches; continuous successful
  RDB background saves every ~5 minutes through 2026-12-04T07:33Z

Classification: **RUNNING, HEALTHY, available internally, not exposed on host.**

### 4.2 Lavalink — RUNNING + HEALTHY, internal network only

- Image `harmony-lavalink:local` (Lavalink 4.2.2, JVM 17.0.18, LavaPlayer 2.2.6)
- `docker inspect`: state running, health healthy, restarts 0, OOM false
- Healthcheck `GET /v4/info` returns 0 on every 10 s sample
- `/v4/info` with password → **HTTP 200**; without password → **401**; wrong header → **403**
  (authorization is enforced, not open)
- Plugins loaded: `lavasrc-plugin:4.8.3`, `youtube-plugin:1.18.2`, `soundy:1.1.1`
- Source managers: bandcamp, twitch, vimeo, local, youtube, soundcloud, http
- `/v4/stats`: players=3, playingPlayers=0, heap used 108.5 MB of 144 MB allocated
  (reservable 1024 MB), lavalinkLoad 0.0036
- Port 2333 is `expose`d only, **not published to the host**
- Log: 22776 lines, 9 warn/error entries, all benign: 404 on `/metrics` (endpoint does
  not exist) and `Authorization missing/failed for 172.18.0.1` which are this audit's
  own unauthenticated probes

Classification: **RUNNING, HEALTHY, available internally, not exposed on host.**

### 4.3 PostgreSQL — RUNNING + HEALTHY

- Image `postgres:16-alpine`, server 16.16
- `docker inspect`: state running, health healthy, restarts 0, OOM false
- Healthcheck `pg_isready` returns 0 on every 10 s sample
- Query executed: database `harmony`, `pg_is_in_recovery=false`, 16 tables in `public`,
  20 rows in `_prisma_migrations`, size 9687 kB
- `pg_stat_activity`: 5 local backends, 1 from `172.18.0.5` (dashboard), 1 from
  `172.18.0.6` (bot)
- Port published to loopback only: `127.0.0.1:5432 -> 172.18.0.4:5432`

Classification: **RUNNING, HEALTHY.**

### 4.4 Discord bot — RUNNING

- Image `harmony-bot:local`, `node dist/index.js`, `NODE_ENV=production`
- `docker inspect`: state running, health healthy, restarts 0, OOM false
- `GET /health` → 200 `{"status":"ok","uptimeSeconds":169398}`
- `GET /ready` → 200, body:
  `checks.gateway=true`, `checks.lavalink=true`, `checks.database="ok"`,
  `guildCount=4`, `lavalink.connected=true`, `lavalink.latencyMs=4`, `tracksPlayed=9`
- Startup log: 48 commands loaded, 32 events attached, "Database terhubung",
  "Store kunci-nilai memakai Redis", "Node Lavalink terhubung", bot ready as
  `♫ M A C E N G ♫#1377` across 4 guilds
- Port 8080 is not published; health is probed from inside the container network

Classification: **RUNNING, HEALTHY, wired to Redis, Postgres, and Lavalink.**

### 4.5 Dashboard — RUNNING

- Image `harmony-dashboard:local`, `next start -p 3000`, Next.js 15.5.27
- `docker inspect`: state running, health healthy, restarts 0, OOM false
- `GET /api/health` → 200
  `{"status":"ok","database":"ok","sharedStore":"ok","readWrite":true,"checkedInMs":14}`
- `sharedStore:"ok"` is dashboard-to-Redis evidence; `database:"ok"` is
  dashboard-to-Postgres evidence
- Port published to loopback only: `127.0.0.1:3000 -> 172.18.0.5:3000`

Classification: **RUNNING, HEALTHY.**

---

## 5. Networks — PASS

- `docker network ls`: `bridge`, `harmony_default`, `host`, `none`
- Active app network: `harmony_default`, driver `bridge`, subnet `172.18.0.0/16`
- Attached containers:

| Container | IP |
|---|---|
| harmony-redis | 172.18.0.2/16 |
| harmony-lavalink | 172.18.0.3/16 |
| harmony-postgres | 172.18.0.4/16 |
| harmony-dashboard | 172.18.0.5/16 |
| harmony-bot | 172.18.0.6/16 |

- `harmony-migrate` is exited and holds no address
- Host-side `docker0` (172.17.0.1/16) is unused and has no carrier; irrelevant to the stack

---

## 6. Internal DNS — PASS

From inside `harmony-bot`:

```
docker exec harmony-bot getent hosts redis lavalink postgres
172.18.0.2        redis  redis
172.18.0.3        lavalink  lavalink
172.18.0.4        postgres  postgres
```

Container resolver is Docker embedded DNS at `127.0.0.11`. Service names resolve, so
`redis://redis:6379`, `lavalink:2333`, and `postgres:5432/harmony` in the container
environment are correct by construction.

---

## 7. Application-to-service connectivity — PASS

Observed established sockets from `/proc/<pid>/net/tcp` and confirmed by container state:

- bot `172.18.0.6` → redis `172.18.0.2:6379`: ESTABLISHED (3 sockets)
- bot `172.18.0.6` → lavalink `172.18.0.3:2333`: ESTABLISHED
- bot `172.18.0.6` → postgres `172.18.0.4:5432`: connected, idle in `pg_stat_activity`
- dashboard `172.18.0.5` → redis `172.18.0.2:6379`: ESTABLISHED
- dashboard `172.18.0.5` → postgres `172.18.0.4:5432`: connected

Independent confirmation from application surfaces: bot `/ready` reports
`gateway=true, lavalink=true, database=ok`; dashboard `/api/health` reports
`database=ok, sharedStore=ok, readWrite=true`.

---

## 8. Playback path — PASS (with a known upstream limitation)

Bot log shows the full chain working: Lavalink node connected, 24/7 voice sessions
joined in 3 guilds, 9 tracks played since start.

Two distinct failure classes appear in the log, neither a container or config fault:

1. `java.net.UnknownHostException: rr1---sn-...googlevideo.com: Try again` while reading
   a Matroska stream. Transient DNS resolution failure inside Lavalink for a
   `googlevideo.com` CDN host.
2. `java.lang.RuntimeException: Not success status code: 403` from
   `YtdlpAudioTrack.process`. YouTube rejecting the stream request.

Both were handled by the existing fallback: the bot logs
"Lagu gagal dimuat — lanjut ke berikutnya" and advances the queue. This is the
YouTube-side rejection the repo already documents in README ("Musik tidak bisa dimuat"),
not a stack outage.

---

## 9. Volumes — PASS

| Volume | Driver | Created | Mounted by |
|---|---|---|---|
| harmony_postgres_data | local | 2026-11-20T20:39:08Z | harmony-postgres `/var/lib/postgresql/data` |
| harmony_redis_data | local | 2026-11-20T20:39:08Z | harmony-redis `/data` |
| harmony_lavalink_plugins | local | 2026-11-20T20:39:08Z | harmony-lavalink `/opt/Lavalink/plugins` |
| harmony_attachment_data | local | 2026-11-22T02:36:41Z | bot `/app/cache/attachments` rw, lavalink `/opt/Lavalink/attachments` ro |

- `docker system df`: volumes 4 active, 88.85 MB, 0 B reclaimable
- `harmony_attachment_data` contains 2 UUID directories, 12 kB, shared correctly between
  writer (bot) and reader (lavalink, read-only)
- Persistence verified: redis AOF is on and rewriting successfully; postgres data dir
  survives since 2026-11-20; 20 migrations already applied

No volume was deleted or pruned during this audit.

---

## 10. Environment references — PASS (names only, no values)

Names present in the `harmony-bot` container environment, values never printed:

`ATTACHMENT_LAVALINK_DIR`, `BOT_INTENTS_MINIMAL`, `DASHBOARD_SECRET`, `DASHBOARD_URL`,
`DATABASE_URL`, `DEFAULT_VOLUME`, `DEV_GUILD_ID`, `DISCORD_CLIENT_ID`,
`DISCORD_MAX_SHARDS`, `DISCORD_SHARD_LIST`, `DISCORD_TOKEN`, `FFMPEG_PATH`,
`GENIUS_ACCESS_TOKEN`, `HEALTH_PORT`, `LAVALINK_HEAP`, `LAVALINK_HOST`,
`LAVALINK_PASSWORD`, `LAVALINK_PORT`, `LOG_LEVEL`, `LYRCLIB_BASE_URL`,
`MAX_QUEUE_SIZE`, `NODE_ENV`, `OAUTH_CLIENT_SECRET`, `PANEL_EXPIRY_SWEEP_MINUTES`,
`POSTGRES_DB`, `POSTGRES_PASSWORD`, `POSTGRES_USER`, `REDIS_URL`,
`RETENTION_SWEEP_HOURS`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`,
`STAY_SWEEP_MINUTES`, `YOUTUBE_OAUTH_ENABLED`, `YTDLP_COOKIES_FILE`, `YTDLP_PATH`

Compose-level hostname overrides confirmed correct: `DATABASE_URL` host is
`postgres:5432/harmony`, `REDIS_URL` host is `redis:6379`, `LAVALINK_HOST` is
`lavalink`. `localhost` is not used inside containers.

No credential value appears in this report.

---

## 11. Findings that need work

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| F-01 | MEDIUM | PostgreSQL rejects 964 authentication attempts for role `test` between 2026-11-30T07:43Z and 2026-12-04T04:59Z. Role does not exist. No bot or dashboard connection is involved. | `docker logs harmony-postgres`: 964 `FATAL: password authentication failed for user "test"`, 0 matches for `172.18.0.5`/`172.18.0.6`; `tests/setup.ts:13` sets `DATABASE_URL=postgresql://test:***@localhost:5432/harmony_test` |
| F-02 | MEDIUM | Dashboard intermittently fails DNS for `discord.com`: 34 `EAI_AGAIN getaddrinfo` events, first 2026-11-29T07:02Z, last 2026-12-04T07:33Z. DNS resolves correctly now (`162.159.135.232`), so it is intermittent, not persistent. | `docker logs harmony-dashboard`; live `dns.lookup` from inside the container succeeds |
| F-03 | MEDIUM | Host filesystem 89% full: 34 G used of 40 G, 4.5 G free. | `df -h /` |
| F-04 | LOW | Lavalink has no `/metrics` endpoint; probes against it return 404 and log a warning. | `GET /metrics` → 404, `PageNotFound` warn |
| F-05 | LOW | No read-only Docker path exists for agents. Audit required root credentials. | `id`: groups `flowpa,sudo`; `sudo` binary absent; `docker` group empty |

F-01 and F-02 are pre-existing conditions, not caused by this audit. F-01 means the test
suite's database-backed cases cannot connect on this host as configured.

---

## 12. Limitations of this audit

- Health values are Docker's own `Health.Status`, read directly via `docker inspect`.
  They are verified, not inferred.
- Host port state was deliberately **not** used as a signal for service availability.
- No load, stress, or failover test was run.
- No secret value was read or printed; environment inspection was limited to variable
  names plus hostname-only parsing of three URLs.
- Root access was used for this audit only. No standing access change was made.

---

## 13. Summary table

| Service | State | Health | Reachable from app | Host-exposed |
|---|---|---|---|---|
| harmony-redis | running | healthy | yes (ESTAB) | no, internal only |
| harmony-lavalink | running | healthy | yes (ESTAB) | no, internal only |
| harmony-postgres | running | healthy | yes (idle in pg_stat_activity) | loopback 127.0.0.1:5432 |
| harmony-bot | running | healthy | n/a (client) | no, internal only |
| harmony-dashboard | running | healthy | n/a (client) | loopback 127.0.0.1:3000 |
| harmony-migrate | exited (0) | n/a | n/a | no |

No service is stopped, unhealthy, undeployed, or unreachable.

---

## 14. Recommendation

Baseline is green and safe to develop against. Before the first coding task:

1. Fix F-01 so database-backed tests can run, or mark them explicitly as skipped with a
   reason. Do not leave a suite that silently fails to connect.
2. Investigate F-02 at the container DNS level; OAuth flows depend on it.
3. Free disk space before building images (F-03).
4. Decide on a scoped read-only Docker path for agents (F-05). Do not grant unrestricted
   root to agents by default.

Branch: `fix/ci-lint-config` (no commit made; this report is uncommitted work).
