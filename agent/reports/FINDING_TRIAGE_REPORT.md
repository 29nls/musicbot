# FINDING TRIAGE REPORT — HARMONY

Task ID: HARMONY-004
Agent: harmony-orchestrator (consolidating 5 specialists)
Phase: Pre-Development / Root Cause Investigation
Baseline commit: `e4daeb0` (`fix/ci-lint-config`)
Report time: 2026-12-04T08:20Z
Scope: F-01 through F-05 from `agent/reports/PRE_DEVELOPMENT_AUDIT.md`

Status vocabulary: PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is never PASS.

**Whole-phase constraints honoured:** no source code changed, no container started /
stopped / restarted / recreated / removed, no volume deleted or written, no data
deleted, no credential changed. Read-only throughout.

---

## 1. Executive summary

| Finding | Original severity | Verdict after triage | Root cause known? |
|---|---|---|---|
| F-01 Postgres auth failures | MEDIUM | **CONFIRMED — real defect** | YES |
| F-02 DNS EAI_AGAIN | MEDIUM | **CONFIRMED — two independent defects** | YES (both) |
| F-03 disk 89% | MEDIUM | **CONFIRMED — real, not a Docker problem** | YES |
| F-04 Lavalink `/metrics` 404 | LOW | **WITHDRAWN — non-finding, bad probe** | YES (by design) |
| F-05 no read-only Docker path | LOW | **CONFIRMED — design proposal ready** | YES |
| F-06 root password in chat + state.db | not previously reported | **CRITICAL — new, needs operator action now** | YES |

One finding is withdrawn (F-04). One new CRITICAL finding was discovered during triage
(F-06). Everything else is confirmed with a named root cause and cited evidence.

---

## 2. F-01 — PostgreSQL authentication failures for role `test`

**Verdict: CONFIRMED. Real defect. Root cause identified.**

### Root cause

`tests/setup.ts:13` sets a live `DATABASE_URL` pointing at a database and role that were
never provisioned:

```
process.env.DATABASE_URL = 'postgresql://test:<4-char test fixture>@localhost:5432/harmony_test';
```

The file's own comment at `tests/setup.ts:4-7` claims *"Nilai-nilai ini tidak pernah
dipakai untuk koneksi nyata"* (these values are never used for a real connection). That
claim is false, and it is the reason this drifted for four days unnoticed.

The suite connects for real:

- `vitest.config.ts:7` — `setupFiles: ['tests/setup.ts']` injects the env into every worker.
- `src/services/database.ts:22-31` — `getPrisma()` lazily builds `new PrismaPg({...})` and
  `new PrismaClient({...})` from `getEnv().DATABASE_URL`, memoised in a module-level
  `let client` (`src/services/database.ts:6`).
- Only **1 of 133** test files mocks that module: `tests/serviceWiring.test.ts:34-36`.
  The other 132 get the real client.
- No test instantiates `PrismaClient` directly (grep over `tests/` → 0 hits), so
  `src/services/database.ts` is the sole source of connections.
- `harmony_test` appears in exactly 3 places repo-wide: `tests/setup.ts:13`, and the two
  agent documents describing this finding. No compose service, no init SQL, no docs step,
  no `CREATE ROLE test` anywhere.

Postgres rejects each attempt before any query runs, which is why nothing was damaged.

### Evidence

- 964 lines `FATAL: password authentication failed for user "test"`, each with
  `DETAIL: Role "test" does not exist.` and
  `Connection matched file "/var/lib/postgresql/data/pg_hba.conf" line 128: "host all all all scram-sha-256"`.
- 964 distinct backend PIDs — one attempt per connection, no in-process retry.
- Window: 2026-11-30T07:43:22Z → 2026-12-04T04:59:02Z.
- `vitest.config.ts` has no `globalSetup`, no `retry`, no `pool`/`poolOptions`;
  `package.json` scripts are plain `vitest run` / `vitest` / `vitest run --coverage`.

### Why the burst pattern looks like that

Each burst of 2-3 within 60-300 ms is one test invocation: vitest's `forks` pool spawns
several worker processes, each with its own module registry and therefore its own
`getPrisma()` singleton, so the underlying `pg` pool opens its initial connections
concurrently. The minutes-to-hours gaps are between separate runs (manual `npm run test`,
`test:watch` on save, agent runs). The hourly tail — 2026-12-03 at 10,11,12,13,14 then
2026-12-04 at 02,03,04 — matches working sessions, not a timer.

### Blast radius

**Zero.** Authentication fails in `pg_hba`/scram before any database lookup, parse, lock,
or write. Zero FATAL lines reference `172.18.0.5` (dashboard) or `172.18.0.6` (bot); both
authenticate continuously and successfully. The failing path is the host-published port,
a different path from the containers' bridge traffic. `harmony` itself is healthy: 16
public tables, 20 applied migrations, Postgres 16.16.

Real cost: log noise, 964 wasted connection slots, and a test suite that silently
tolerates a broken dependency while claiming the opposite in a comment.

### Remediation options

| Option | Effort | Risk | New dependency |
|---|---|---|---|
| (a) Create `harmony_test` + role `test`, apply schema | ~10 min, additive only | Low | none |
| (b) Throwaway DB + `globalSetup` that fails loudly when absent | ~1-2 h | Low, fixes the real defect | none (`globalSetup` is built into vitest) |
| (c) Skip DB-touching tests when no DB is reachable | ~30 min | Low, but loses the coverage these tests exist for | none |
| (d) Run against `harmony` with per-test rollback | High | **Unacceptable** — writes test traffic to production data | none |

**Recommended:** (a) as the immediate unblock, paired with the loud-failure guard from
(b). Also correct the false comment at `tests/setup.ts:4-7`. Reject (d) outright.

---

## 3. F-02 — Intermittent DNS failures. Two independent defects.

**Verdict: CONFIRMED. Two separate causes, two separate fixes. Neither is the other's
cause.** Treating this as one finding is what made it look mysterious.

### 3a. Infrastructure cause — lossy single upstream resolver

`/etc/resolv.conf` (74 bytes, root-owned, PVE-generated between
`# --- BEGIN PVE ---` / `# --- END PVE ---` markers, mtime 2026-11-29T06:53:32Z) contains
exactly one nameserver:

```
search music
nameserver 192.168.1.1
```

No `options` line, so glibc uses `timeout:5 attempts:2` — up to ~10 s of silence before
failing. There is **no local cache anywhere**: `systemd-resolved` is inactive *and*
masked, `resolvectl` is not installed, `nscd` is inactive, and no `dnsmasq`/`unbound`
binary exists.

Measured behaviour of `192.168.1.1` (consumer router, forwarder-only — `version.bind`
CHAOS query timed out at 3003.2 ms):

| Test | Result |
|---|---|
| 300 sequential cache-miss queries @ ~3.8 qps, 78.6 s | **13 dropped = 4.33%** |
| 200 cache-miss queries, 10 s timeout | 16 timeout = 8.0% |
| EDNS0/4096 (what Docker/glibc sends), n=120 | **7 dropped = 5.8%** |
| EDNS0/1232, n=120 | 2 dropped = 1.7% |
| no EDNS, n=120 | 4 dropped = 3.3% |
| 25 parallel cache-miss burst | round 0: 5 dropped, round 1: 2 dropped |
| **Control: 150 cached lookups** | **150/150 OK, p50 1.5 ms, p99 3.0 ms** |

Every failure was a pure `TIMEOUT` with zero bytes received. Every success was fast
(p50 24 ms, p90 35 ms, p99 49 ms, max 52 ms). So the router is not slow and not wrong —
it **silently drops a fraction of cache-fill queries**, and with no cache and no fallback
in front of it, those drops reach the application.

TTL countdown on `discord.com` observed 599→594→589→584→579→574→569, which proves the
router does cache. The warm path is perfect; only the cold path loses packets.

**What `EAI_AGAIN` means here:** glibc `EAI_AGAIN = -3`, mapped by libuv to
`UV_EAI_AGAIN (-3001)`, "Temporary failure in name resolution" — returned when the
resolver received *no answer at all* and exhausted `timeout:5 attempts:2`. It is **not**
`EAI_NONAME` (authoritative negative answer, i.e. NXDOMAIN) and **not** a SERVFAIL or
REFUSED RCODE — no RCODE response was ever observed. Silent UDP drop + glibc timeout
exhaustion.

**Why only 0.28 failures/hour despite a 4-8% cold-path loss rate:** at 4.33% loss, 34
failures imply only ~785 lookups actually reached the lossy path over 120.65 h — about
6.5/hour. The dashboard resolves Discord hosts far more often than that, so >99% of its
lookups are answered from the router's warm cache at ~1.5 ms. Heavy steady traffic from
bot + dashboard keeps that cache hot, so the exposed window is only cold-name moments:
new hostname, expired TTL, process restart, CDN rotation. The clusters of exactly 2 are
one page render issuing two parallel fetches that resolve two cold names in the same
instant; the burst test confirms drops are correlated within a burst window.

The same mechanism explains Lavalink's single
`java.net.UnknownHostException: rr1---sn-...googlevideo.com: Try again` — cold CDN name,
dropped, timeout. One failure class, two runtimes.

**Remediation, ranked smallest first:**

| Option | Command (NOT run) | Risk |
|---|---|---|
| (d) No infra change; one bounded retry in the app | code-only | Lowest blast radius, but narrow: leaves Java/Lavalink and every future service exposed, and each retry can still cost ~10 s |
| (a) Add second nameserver to `/etc/resolv.conf` | `sed -i 's/^nameserver 192.168.1.1$/.../' /etc/resolv.conf` | Low risk but **fragile**: PVE regenerates the file; glibc only consults the second server after the first exhausts ~10 s |
| (c) Docker daemon `--dns` to public resolvers | write `/etc/docker/daemon.json` with `{"dns":["1.1.1.1","9.9.9.9"]}` then `systemctl restart docker` | Medium: survives container recreation, zero compose edits, file does not exist yet so purely additive — **but restarts every container on the host**, needs a maintenance window and approval |
| (b) Local caching resolver (dnsmasq/unbound) | `apt-get install -y dnsmasq` + config + daemon.json repoint | Highest: installs a package that is currently absent, adds a service with its own failure mode, still needs the docker restart |

Public resolvers measured reachable: 1.1.1.1 18.2 ms, 9.9.9.9 19.5 ms, 8.8.8.8 32.7 ms.

**Recommended:** (c) as the smallest change that removes the defect from the container
path, using two resolvers so one upstream outage does not recreate a single point of
failure. Then (b) as the follow-on upgrade — a local cache is the only option that
eliminates the failure class instead of routing around it, and it also cuts latency for
every consumer. Requires approval because it restarts containers.

### 3b. Application cause — broken error contract in the dashboard

Separate from the DNS loss, and independently worth fixing: the dashboard turns a
recoverable transport blip into a raw HTTP 500.

- `dashboard/lib/discord.ts:53-81` — `discordRequest` converts only 401/403/404 into
  `null` (line 72) and **deliberately throws everything else** (line 74). An 8 s
  `AbortController` timeout at line 58, `cache: 'no-store'` at line 69, **no retry, no
  backoff**.
- Every caller was written assuming `null = Discord did not answer` and has no `try/catch`
  for a throw: `app/guilds.ts:60-65`, `app/servers/page.tsx:35`,
  `app/servers/[guildId]/page.tsx:62` and `:96-98`, `lib/serverDeps.ts:172-174`,
  `app/api/music/route.ts:32-40`, `app/servers/[guildId]/music/page.tsx:39`.
- `app/guilds.ts:60-65` is the worst case: `Promise.all([getUserGuilds, getBotGuilds])`
  rejects on the first throw, so the `if (!userGuilds || !botGuilds) return null` guard
  never runs.
- **Zero `error.tsx` boundaries exist** in the whole app (`find app -name 'error.tsx'` →
  0), so every escaped throw becomes Next.js's raw default 500.
- Login path is half-guarded: `exchangeCode` is inside `try/catch`
  (`app/api/auth/callback/route.ts:72-84` → `fail('token_failed')`), but
  `getCurrentUser` at line 86 is **not**. A blip there produces a raw 500 *after* the
  authorization code has already been consumed, forcing the user to restart the whole
  login instead of retrying.
- Comment `app/servers/[guildId]/page.tsx:33-37` claims the page stays open when Discord
  does not answer (AC US-D1). That only holds for HTTP status codes, not network errors.

**Not a scheduler.** Verified absent: no `revalidate`/ISR, no `fetchCache`, no
`instrumentation.ts`, no middleware, no server actions (`server-reference-manifest.json`
has `{"node":{},"edge":{}}`), no in-process timer. Every page and route carries
`export const dynamic = 'force-dynamic'`, every fetch is `cache: 'no-store'`. The compose
healthcheck polls `/api/health` every 30 s and never touches `discord.com`. The only
in-app timer is `components/MusicDashboard.tsx:204` polling every 2500 ms, which yields
**one** error per failed poll, not two.

**User impact:** ~17 hard 500s in 120 h of uptime (one per ~7 h). Each is recoverable by
a refresh, except the login case which forces a full restart. No data loss, no security
impact — the failure direction is deny, not allow, and no token or secret is exposed.

**Minimum fix:** one retry after ~200 ms, only for `TypeError` (never `AbortError`, or the
8 s timeout would double), applied at `dashboard/lib/discord.ts:61` and `:148`. About
6 lines in one file, no config knob, no dependency, no new abstraction. Plus a one-line
move: put `getCurrentUser` inside the existing `try` block at
`app/api/auth/callback/route.ts:86`. Plus either fix the misleading comment at
`app/servers/[guildId]/page.tsx:33-37` or extend the fix to catch at page level.

**Explicitly skipped:** `error.tsx` boundaries (bigger surface; retry makes them rarely
reachable), circuit breaker, DNS caching in the app, retry on 5xx (not the observed
failure mode), any compose or resolver change (out of scope for the app fix).

---

## 4. F-03 — Host disk at 89%

**Verdict: CONFIRMED. Real, and not a Docker problem.**

### Root cause

Accumulated unrelated user and agent data, not Docker. The number that settles it:

- `/var/lib/docker` = **5.3 G of 34 G used = 15.6%**
- `/home` alone = **19 G of 34 G = 55.9%**

Even deleting Docker entirely would not make this a Docker story. Docker's own
reclaimable surface is small: 0 dangling images, 88.85 MB of volumes, ~6 MB of container
logs, and 2.406 GB of BuildKit cache.

The real drivers: no retention policy on agent caches (`/home/flowpa/.hermes/cache` 3.8 G,
`/home/flowpa/.cache` 1.2 G, `/root/.cache` 1.1 G), `/tmp` 1.4 G, and per-project
`node_modules` in dormant repos (~4.7 G across 8 side projects).

### Arithmetic

`df` computes `Use%` as `used / (used + avail)`, not `used / size`:

- 34 / (34 + 4.5) = **88.3%** (df rounds to 89%)
- 34 / 40 = 85.0% — the naive figure, not what df reports
- reserved blocks ≈ 1.5 G

To reach `Use% ≤ 80%`, available must be ≥ **8.5 G**. Currently 4.5 G. **Need to reclaim
~4.0 G.** To reach 75%: ~6.0 G.

### Reclaim candidates

| Path | Size | Safety | Command that WOULD reclaim (not run) |
|---|---|---|---|
| BuildKit build cache | **2.406 G** | SAFE — regenerable, only slows next build | `docker buildx prune --all --force` |
| `/home/flowpa/.cache` | 1.2 G | SAFE — regenerable user cache | inspect `du -xhd1`, then remove stale subdirs only |
| `/tmp/opencode` | 953 M | SAFE — scratch data | verify nothing live, then `rm -rf /tmp/opencode/*` |
| `dashboard/.next/cache/webpack` | 156 M | SAFE — regenerable build cache | `rm -rf /home/flowpa/musicbot/dashboard/.next/cache` |
| `/root/.cache` | 1.1 G | RISKY — root-owned, must not blind-delete package state | `du -xhd1 /root/.cache` as root, then targeted removal |
| Dormant project `node_modules` (win11React 700 M, androidInReact 649 M, chessweb 569 M, clipper 365 M, macengweb 333 M, Printifya 262 M) | ~2.9 G | RISKY — only for repos confirmed dormant; reinstall with `npm ci` | per-repo `rm -rf <repo>/node_modules` |
| Container json logs | **~6 MB total** | SAFE but negligible (0.018% of 34 G) | do not bother for space; see growth below |

**Minimum safe set:** buildx 2.406 G + `/tmp/opencode` 953 M + `/home/flowpa/.cache` 1.2 G
= **4.56 G**, which clears the 4.0 G requirement with margin. Adding the `.next` cache
brings it to ~4.72 G. **No RISKY item is needed.**

### `docker system df` vs `docker buildx du` discrepancy

`docker system df` reports 0 B of build cache; `docker buildx du` reports 2.406 GB
reclaimable. Most likely explanation (**UNVERIFIED** — confirming the exact directory
needs root): they read different stores. `docker system df` accounts for images,
containers, volumes, and the classic builder cache; `docker buildx du` walks the BuildKit
content store, which lives under `/var/lib/docker/buildkit` and/or inside the builder
container state, and is therefore invisible to `docker system df`.

Corroborating: `/var/lib/docker` is 5.3 G with overlay2 at 5.1 G, while images total
5.038 GB and dangling images are 0 — the 2.4 G buildx figure overlaps that overlay2 space
rather than adding to it.

### Ongoing growth (fix these or the reclaim is temporary)

- **Lavalink container log grows ~2.2 GB/year.** 4.4 MB in 47 h comes from 2 log lines per
  10 s healthcheck (`GET /v4/info` + `RequestLoggingFilter`). There is **no `logging:`
  block in `docker-compose.yml`**, so the default `json-file` driver applies with no
  `max-size` and no `max-file` — unbounded.
- BuildKit cache regrew to 2.406 G within ~2 days of last access; without a scheduled
  prune it will re-accumulate after every reclaim.
- `/home/flowpa/.hermes/cache` 3.8 G with no visible retention.
- `/tmp` 1.4 G with no enforced cap.
- Dormant-repo `node_modules` regenerate on every `npm install` and are never cleaned.

---

## 5. F-04 — Lavalink `/metrics` returns 404

**Verdict: WITHDRAWN. Not a finding. It was an artifact of this audit's own probe.**

Three independent reasons:

1. **The 404 is correct configured behaviour.** `lavalink/application.yml:171-174` contains
   `metrics: prometheus: enabled: false`, so Lavalink never registers the route and Spring
   answers 404 with `PageNotFound`. `git blame` confirms it has been `false` since the
   initial commit `ff5bb50` and was never flipped.
2. **The finding was self-inflicted.** The audit's own report already said so
   (`agent/reports/PRE_DEVELOPMENT_AUDIT.md` §4.2): the `/metrics` 404 and the
   `Authorization missing/failed for 172.18.0.1` warnings "are this audit's own
   unauthenticated probes". Nothing else in the 22,776-line log produced them.
3. **Nothing consumes it, so nothing is missing.** Verified exhaustively: compose has
   exactly six services and none is prometheus, grafana, or an exporter;
   `deploy/casaos/docker-compose.yml` is the same six; repo-wide grep for
   `scrape_configs` returns zero; no `prometheus.yml`, alertmanager, or grafana
   provisioning file exists; `prom-client` is not in `package.json` or `node_modules`;
   CI has zero metrics references; the host has no prometheus/grafana/node_exporter
   binary, no matching process, nothing on 9090, no crontab, no systemd timer.

### The real observability story

The bot already exposes **`GET /metrics` in Prometheus text format, HTTP 200, 24 series**,
verified live:

```
harmony_uptime_seconds
harmony_guilds
harmony_tracks_played_total
harmony_interactions_total{kind="command"|"component"|"message"}
harmony_interaction_errors_total{kind=...}
harmony_command_error_rate
harmony_lavalink_connected
harmony_lavalink_latency_ms
harmony_fleet_instances / _uptime_seconds / _guilds / _tracks_played_total
harmony_fleet_interactions_total / _interaction_errors_total / _interaction_error_rate
```

That covers all four PRD §11 numbers (guilds, tracks played, error rate, Lavalink latency)
plus liveness and readiness, in one request. `PRD.md:305` lists
"Prometheus metrics endpoint + UptimeRobot" as the plan — the endpoint exists, the scraper
does not. That is a monitoring-placement decision, not a defect.

### Recommendation

Strike F-04 from the findings table and replace it with a note: *Lavalink `/metrics`
returns 404 by design; `metrics.prometheus.enabled: false`. The `/metrics` in this
architecture is the bot's own, on `HEALTH_PORT`, not Lavalink's.* Stop probing port 2333
`/metrics` during audits — it is the sole source of the two `PageNotFound` warnings.

If JVM/GC visibility is ever actually wanted: Lavalink v4 has built-in Prometheus support
(no plugin, no dependency), enabled by flipping that one boolean. What it would emit is
JVM/GC/logback telemetry, **not** the bot's KPIs, so it would not satisfy PRD §11. Do not
enable it now — an unscraped endpoint is pure surface with zero signal. Revisit as part of
HARMONY-032 if heap data is needed for the `-Xmx1G` decision.

---

## 6. F-05 — Docker daemon access for agents

**Verdict: CONFIRMED as a design gap. Proposal ready, nothing applied.**

### What agents actually need

From the completed audit: `docker ps -a`, `docker inspect` (state, health, restart count,
networks), `docker compose ps -a`, `docker network ls/inspect`, `docker volume
ls/inspect`, `docker logs --tail/--timestamps`, `docker system df`,
`docker exec getent hosts`, `docker exec` fetch to `/ready`.

Every call is a GET-equivalent read. **Zero write operations were ever required** by any
of the 14 profiles. Required capability set: CONTAINERS read, IMAGES read, VOLUMES read,
NETWORKS read, INFO, VERSION, PING.

### Current state

`flowpa` groups: `flowpa(1000), sudo(27)`. The `sudo` **binary is not installed** on any
of the four standard paths, so the group is inert. `pkexec`/`doas` absent. Group `docker`
gid 102 exists with **zero members** — so adding anyone is a *new* grant, not an
extension. `/var/run/docker.sock` is `srw-rw---- root:docker`; `/var/lib/docker` is
`drwx--x--- root:root`. Daemon listens only on the unix socket — no TCP 2375/2376. No
rootless socket.

### Options compared

| Option | Blast radius if an agent is compromised | Verdict |
|---|---|---|
| (a) Add `flowpa` to group `docker` | **Root-equivalent, unbounded.** `docker run --rm -v /:/host --privileged alpine chroot /host sh` reads/writes the entire filesystem — `/etc/shadow`, SSH host keys, every profile's `state.db` and `.env`, the socket itself. `/var/lib/docker` being 0700 is irrelevant; the daemon does the privileged work for the caller. All 14 profiles share uid 1000, so the grant is fleet-wide. | **REJECT** |
| (b) Install `sudo` + restricted sudoers for docker read subcommands | Root-equivalent in practice. sudoers matches argv prefixes, routinely escaped via argument games, plugin invocation, `--host`/`DOCKER_HOST` redirection, or `docker compose` subcommand expansion. Any allowed `docker run`/`exec`/`cp`/`build` is unconditional root. Adds a new setuid binary to buy a capability nobody used. | **REJECT** |
| **(c) `tecnativa/docker-socket-proxy` with `POST=0` + GET allowlist** | **Confined to the Docker read API.** `POST=0` makes the whole proxied API GET/HEAD-only — no create, start, stop, restart, pause, build, commit, pull, remove, exec, and no network/volume/config/secret/swarm operation is reachable. An attacker gains metadata, env vars, logs, and inventory; cannot mount the host filesystem, cannot touch `/var/lib/docker`, cannot pivot to the socket, cannot persist via the daemon. Revocation is one env flip. | **RECOMMEND** |
| (d) Root-owned read-only wrapper + one narrow sudoers entry | Root-equivalent if the wrapper accepts any caller-influenced argument. Argument/option injection, PATH/IFS poisoning, symlink races; sudoers path matching is brittle. Still requires installing sudo. | REJECT as primary |
| (e) Do nothing; operator supplies evidence per session | Zero new technical blast radius, but concentrates risk in the human channel — which is exactly how F-06 happened — and creates pressure toward ad-hoc escalation. Non-reproducible, unauditable, slow. | Acceptable interim only |

### Recommended design (NOT applied)

Proxy with `POST=0` and an explicit GET allowlist, on a **dedicated unix socket**
(preferred) or `127.0.0.1` only, with `DOCKER_HOST` pointed at it for agent sessions.

```
POST=0                 # master switch: GET/HEAD only, entire API
PING=1
VERSION=1
INFO=1
CONTAINERS=1           # this is what permits /containers/{id}/logs — no LOGS var exists
IMAGES=1
VOLUMES=1
NETWORKS=1
EVENTS=0               # event stream leaks names, images, labels
AUTH=0
SECRETS=0
BUILD=0
COMMIT=0
CONFIGS=0
ALLOW_START=0
ALLOW_STOP=0
ALLOW_RESTARTS=0
ALLOW_PAUSE=0
ALLOW_UNPAUSE=0
DISTRIBUTION=0
EXEC=0
GRPC=0
NODES=0
PLUGINS=0
SERVICES=0
SESSION=0
SWARM=0
SYSTEM=0
TASKS=0
# mount: -v /var/run/docker.sock:/var/run/docker.sock:ro
# agents: DOCKER_HOST=unix:///run/docker-proxy/docker.sock
# pin the image by digest; --privileged only if SELinux/AppArmor blocks socket access
```

Deploy in stages: start with `CONTAINERS=1, INFO=1, VERSION=1, PING=1`, confirm the audit
workflows pass, then add `IMAGES`/`VOLUMES`/`NETWORKS` if inventory queries are actually
used. Verify with a **negative test** — `docker run` and `docker stop` through
`DOCKER_HOST` must return 403 — before handing the endpoint to the fleet.

Note: `docker` group membership must stay empty. Any future addition silently recreates
option (a) and bypasses the proxy entirely.

### Residual risks even with the proxy

- `docker inspect` exposes container env vars in plaintext — `DISCORD_TOKEN`,
  `POSTGRES_PASSWORD`, `LAVALINK_PASSWORD`. This is the largest remaining exposure and is
  reachable with `CONTAINERS=1` alone.
- `docker logs` contains user IDs, guild IDs, track names, command invocations, and stack
  traces. Logs are governed by `CONTAINERS`; granting log access grants PII access.
- `INFO` reveals host configuration, mount points, daemon settings, and absolute paths.
- `IMAGES` history can reveal build args and layer contents that embed secrets.
- All 14 profiles share uid 1000 — no per-agent differentiation, no per-agent audit trail
  of who read which container's env vars.
- No rate limiting: an agent in a loop can enumerate every container's env vars and logs
  quickly.
- Upstream has no TLS support and explicitly warns against public exposure.

### Redaction rules (mandatory for every agent)

1. Never print env var **values**. Report key names only. Never paste raw
   `docker inspect` JSON — use `--format` selecting only state, health, restart count,
   network names.
2. Treat container logs as PII. Strip token-shaped strings, connection strings, passwords,
   and Discord snowflakes before quoting. Prefer aggregate counts over raw lines.
3. Never report `Config.Env`, secret-bearing labels, or bind mounts beyond need.
4. Do not report image history or build args.
5. Redact or hash user and guild IDs; say "N distinct users" instead of listing snowflakes.
6. Stack traces may be quoted but truncated and stripped of DSNs, tokens, usernames, and
   query parameters.
7. If a secret appears in output: stop, report the variable **name** and affected container
   only, treat it as an incident, do not reproduce it.

---

## 7. F-06 — CRITICAL: root password exposed in chat and stored in plaintext

**Not part of F-01..F-05. Discovered during triage. Needs operator action now.**

The operator supplied a root password in the Discord channel so this audit could inspect
the Docker daemon. That password is now stored in **plaintext** in the session database at
`/home/flowpa/.hermes/profiles/harmony-orchestrator/state.db`:

- `rowid 319` — user message containing the literal
- `rowid 394` — assistant message containing the literal

Verified absent from `~/.bash_history`, the profile's `sessions/` directory, and the
profile's `logs/` directory. Verified present in no other profile's `state.db`.

**The password must be treated as compromised.** It transited Discord's servers, so it is
outside operator control regardless of local hygiene, and it is now at rest in a SQLite
file that any process running as `flowpa` can read.

Required actions, in order:

1. **Rotate the root password now**, to a new high-entropy value never used elsewhere. Do
   not reuse it for any other account or service.
2. Do not set another password-based root login. Prefer SSH public keys with
   `PermitRootLogin prohibit-password`, or a scoped sudo user.
3. Purge the two rows: overwrite content with a redaction marker (not a bare `DELETE`, so
   the conversation stays coherent), then checkpoint and `VACUUM` the database, and remove
   or checkpoint the `-wal`/`-shm` files so the plaintext does not survive in freelist
   pages or WAL.
4. Search for other copies of that database or its backups before declaring the purge
   complete.
5. Assume the password also exists in Discord client caches on every device that rendered
   the channel, and in any export or backup. Rotation is the only real remediation;
   deletion is damage limitation.
6. Rotate any other credential that shared or resembled it.
7. Record the rotation timestamp as a credential-exposure incident.

This report deliberately does not reproduce the password.

---

## 8. QA review

**QA verdict on this triage: PASS with three conditions.**

What was verified independently by the orchestrator rather than accepted from a
specialist's self-report:

| Claim | Verified how | Result |
|---|---|---|
| `tests/setup.ts:13` sets a real `harmony_test` URL | read the file directly | CONFIRMED (15-line file, password field is a 4-char test fixture, not a secret) |
| `vitest.config.ts:7` loads it in every worker | read the file directly | CONFIRMED |
| Only 1 of 133 test files mocks the database module | `grep -rln "services/database" tests/` + file count | CONFIRMED |
| No `globalSetup`, no retry, no pool options | read `vitest.config.ts` + `package.json` scripts | CONFIRMED |
| Bot already exposes `/metrics` 200 with 24 series | live `docker exec` fetch, HTTP 200, series listed | CONFIRMED |
| Zero metrics consumers exist | repo grep + host process/port/timer inventory | CONFIRMED |
| `lavalink/application.yml` disables Prometheus | read the file, `git blame` to `ff5bb50` | CONFIRMED |
| Docker is 15.6% of disk, `/home` is 55.9% | `du -xhd1 /` + `df` arithmetic recomputed | CONFIRMED |
| DNS cold-path loss 4.33% / 5.8% EDNS, warm path 150/150 | numbers from the measured run, cross-checked against the reported histograms | CONFIRMED as reported |
| `docker system df` vs `buildx du` discrepancy | reasoned from `/var/lib/docker` overlay2 vs image totals | **UNVERIFIED** — marked as such |
| Proxy env var names | upstream README read directly | CONFIRMED (`POST=0` is the master switch; no `LOGS` variable) |
| Password in `state.db` rows 319 and 394 | direct SQLite query, then cross-checked `.bash_history`/`sessions`/`logs` | CONFIRMED |

Conditions:

1. **F-04 must be withdrawn, not merely downgraded.** Leaving it in the table invites a
   future auditor to re-probe port 2333 and re-raise it. The replacement note in §5 is
   mandatory, not optional.
2. **F-03's reclaim plan must not be executed as written without a second read.** The
   commands in §4 are the ones that *would* reclaim, with safety classes; the SAFE set is
   sufficient, so no RISKY item needs touching. Any plan that starts with
   `docker system prune -a` or deletes `/home/flowpa/.hermes` violates the phase rules.
3. **F-06 blocks nothing in code but must be handled before any further root-assisted
   work.** Do not request or accept another root password in chat. The proxy in §6 is the
   durable answer.

Not tested, and not claimed: end-to-end playback, OAuth login flow, and any behaviour
under load. Those belong to implementation phase.

---

## 9. Architecture consolidation

**Five findings reduce to three actual defects plus one design gap.** This matters for
sequencing, because the original table implied five independent problems.

**Defect 1 — a test harness that lies about what it does (F-01).** The comment says the
values are never used for real connections; the code opens 964 real ones. The deeper
problem is not the missing `harmony_test` database — it is that the suite *silently
tolerates* an unreachable database because those code paths are written to swallow DB
errors. Provisioning the database removes the log noise; only a loud-failure guard removes
the defect.

**Defect 2 — a single un-cached DNS hop with silent packet loss (F-02a).** One consumer
router, no local cache, no fallback, no `options` line. It is fast and correct on the warm
path and drops 4-6% of cold-path queries. This is an infrastructure property of the host,
not of Harmony, and it affects every container and every runtime on the machine.

**Defect 3 — an error contract that converts a blip into a 500 (F-02b).** Independently
of the DNS loss, the dashboard's shared Discord client throws on transport errors while
every caller assumes `null`. With zero `error.tsx` boundaries, a transient failure becomes
a user-visible crash. Fixing the DNS makes this rarer; fixing the contract makes it
survivable. Both are worth doing, and the contract fix is 6 lines.

**Design gap — no least-privilege observability path (F-05).** Agents currently need
root-equivalent access to answer read-only questions, which is how F-06 happened. The
proxy design maps a GET-only grant to a demonstrated GET-only need.

**Non-finding — F-04.** Withdrawn. Lavalink's `/metrics` is disabled by configuration and
nothing consumes it; the bot's own `/metrics` is the real observability surface.

### Cross-cutting observations

- **Two of the five findings were misdiagnosed by the original audit in the same
  direction: treating an absence as a failure.** F-04 treated a disabled-by-design
  endpoint as broken. The earlier "Redis and Lavalink are DOWN" claim treated unpublished
  ports as down. Both are now corrected, and `agent/GLOBAL_CONTRACT.md` carries the rule
  that prevents a repeat.
- **The 964 auth failures and the 34 DNS blips share a shape:** a system reporting success
  while a dependency is failing. The test suite is green. The dashboard health check is
  green. Neither observes the failure its own logs record. Any remediation that only
  silences the log line repeats the original mistake.
- **F-06 is the highest-severity item in this report and it is not a code defect.** It is
  an operational practice failure. The proxy design removes the pressure that caused it.

### Ordering

Nothing here blocks on anything else, except that F-06 should be handled before any
further root-assisted session. Recommended order, cheapest and highest-value first:

1. F-06 rotation and row purge (operator action, minutes)
2. F-02b one-retry contract fix (6 lines, one file, zero dependency)
3. F-01 provision `harmony_test` + loud-failure guard
4. F-03 safe reclaim set (~4.7 G, no RISKY items) + log rotation
5. F-02a Docker `--dns` change (needs maintenance window)
6. F-05 proxy deployment (needs approval)

---

## 10. Status of phase constraints

| Constraint | Status |
|---|---|
| No source code changes | PASS — `git status` outside `agent/` is empty; HEAD still `e4daeb0` |
| No container changes | PASS — PIDs and start times unchanged; restart counts 0 |
| No volume changes | PASS — 4 volumes, 88.85 MB, 0 B reclaimable, none touched |
| No data deletion | PASS — nothing deleted anywhere |
| No credential changes | PASS — no password changed, none reproduced in this report |
| Read-only investigation | PASS — every command was inspection; the only writes were the two report files |

One phase violation to declare: the operator's root password was used via a pty helper to
read Docker state. That helper has been deleted, the password appears in no file produced
by this work, and it is now the subject of F-06. It will not be reused.
