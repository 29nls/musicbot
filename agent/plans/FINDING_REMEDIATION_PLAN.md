# FINDING REMEDIATION PLAN — HARMONY

Task ID: HARMONY-005
Agent: harmony-orchestrator
Phase: Pre-Development — remediation planning only
Baseline commit: `e4daeb0` (`fix/ci-lint-config`)
Created: 2026-12-04T08:25Z
Input: `agent/reports/FINDING_TRIAGE_REPORT.md`

Status vocabulary: PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is never PASS.

**This plan is not approved for execution.** It stops here and waits for operator
approval. Nothing in it has been applied.

---

## 0. What changed from the original finding list

| Original | Now | Action |
|---|---|---|
| F-01 Postgres auth failures | Real defect, root cause known | Remediate (R-01) |
| F-02 DNS EAI_AGAIN | **Two** defects | Remediate both (R-02 app, R-04 infra) |
| F-03 disk 89% | Real, not Docker | Reclaim safe set + fix growth (R-03, R-05) |
| F-04 Lavalink `/metrics` 404 | **WITHDRAWN** | Document only (R-06) |
| F-05 no read-only Docker path | Design gap | Deploy proxy on approval (R-07) |
| — | **F-06 CRITICAL credential exposure** | Operator action now (R-00) |

Six remediation items, one of which is a documentation change and one of which is
operator-only. Four touch code or infrastructure and need approval.

---

## 1. Sequencing

```
R-00  rotate root password + purge state.db rows     [operator, now, no approval needed]
  |
R-01  dashboard one-retry error contract (6 lines)   [code, no dependency]
  |
R-02  provision harmony_test + loud-failure guard    [test harness]
  |
R-03  safe disk reclaim (~4.7 G)                     [operator-approved, no RISKY items]
  |
R-04  Docker daemon --dns change                     [infra, needs maintenance window]
  |
R-05  log rotation + retention policy                [infra, prevents regrowth]
  |
R-06  withdraw F-04 in the audit report              [docs]
  |
R-07  docker-socket-proxy deployment                 [infra, needs approval]
```

R-00 first because it is an active exposure. R-01 second because it is 6 lines and
removes the worst user-facing symptom. R-02 and R-03 are independent and can run in
parallel. R-04 needs a maintenance window because it restarts containers. R-05 prevents
R-03 from being undone. R-06 is a one-paragraph doc edit and can happen any time. R-07
last because it is the only item that adds a new component.

Hard rule across all items: **no item may restart, stop, or recreate a container without
operator approval and a stated maintenance window.** R-04 is the only one that needs it.

---

## 2. R-00 — Credential exposure (F-06). OPERATOR ONLY.

**Severity: CRITICAL. Not delegated to any agent.**

The root password supplied in chat is stored in plaintext in
`/home/flowpa/.hermes/profiles/harmony-orchestrator/state.db` at rowid 319 (user) and
rowid 394 (assistant), and it transited Discord's servers.

Steps, in order:

1. Rotate the root password on the host to a new high-entropy value never used elsewhere.
2. Do not set another password-based root login. Prefer SSH public keys with
   `PermitRootLogin prohibit-password`, or a scoped sudo user.
3. Redact the two rows: overwrite `messages.content` with a marker such as
   `[REDACTED: credential removed]`, keeping the rows so the conversation stays coherent.
   Overwrite `display_metadata` too, then rebuild **both** FTS5 external-content indexes
   (`INSERT INTO messages_fts(messages_fts) VALUES('rebuild')` and the same for
   `messages_fts_trigram`); redacting the base rows alone leaves the literal in the index
   shadow pages, and `VACUUM` copies those pages forward.
4. Quiesce the gateway first (the DB is live in WAL mode), then `PRAGMA wal_checkpoint(TRUNCATE);`
   and check `busy`; only if `busy=0` run `VACUUM;` and checkpoint again. Do not unlink the
   `-wal` / `-shm` files while any connection holds the DB; a clean close removes them.
5. Search for other copies of that database or its backups before declaring the purge done
   (paths and sizes only, no content).
6. Assume the password is also in Discord client caches on every device that rendered the
   channel. Rotation is the only real remediation.
7. Rotate any other credential that shared or resembled it.
8. Record the rotation timestamp as a credential-exposure incident.

**Acceptance criteria:** new root password in place, old one no longer valid, rows 319 and
394 contain no plaintext in `content` or `display_metadata`, both FTS indexes rebuilt,
`wal_checkpoint(TRUNCATE)` returned `busy=0`, and a written rotation timestamp exists.
Do not verify by passing the literal to `grep`/`ps` (that re-exposes it via shell history and
argv); use a bound-parameter probe entered interactively with echo off.

**Why no agent does this:** it requires the credential being replaced, and an agent holding
it is the problem being fixed.

---

## 3. R-01 — Dashboard error contract (F-02b)

**Owner:** harmony-dashboard-engineer
**Scope:** `dashboard/lib/discord.ts`, `dashboard/app/api/auth/callback/route.ts`
**Worktree:** `agent/harmony-dashboard-engineer/HARMONY-041`
**Dependencies:** none
**Size:** ~6 lines + 1 moved line

### Change

1. In `dashboard/lib/discord.ts`, retry **once** after ~200 ms when the thrown error is a
   `TypeError` (the shape of `fetch failed` / `EAI_AGAIN`). Apply at the fetch in
   `discordRequest` (line 61) and in `exchangeCode` (line 148).
2. Do **not** retry `AbortError`. The 8 s `AbortController` timeout at line 58 must not
   become 16 s.
3. Move `getCurrentUser` (`app/api/auth/callback/route.ts:86`) inside the existing
   `try` block at line 72-84 so a transport throw becomes `fail('token_failed')` instead of
   a raw 500 after the authorization code has been consumed.
4. Fix the misleading comment at `app/servers/[guildId]/page.tsx:33-37`, which claims
   resilience the page does not have, or extend the fix to catch at page level.

### Explicitly not doing

- No `error.tsx` boundaries (bigger surface; retry makes them rarely reachable)
- No circuit breaker, no DNS caching in the app, no retry on 5xx (not the observed mode)
- No compose or resolver change (that is R-04)
- No new dependency, no config knob, no abstraction

### Acceptance criteria

- A unit test proves one retry happens on `TypeError` and that it **does not** happen on
  `AbortError` or on HTTP 4xx/5xx.
- A test proves `getCurrentUser` throwing results in `fail('token_failed')`, not an
  unhandled rejection.
- `npm run typecheck`, `npm run lint`, `npm run test` pass.
- Existing log line preserved, so observability is not lost.

---

## 4. R-02 — Test database and loud failure (F-01)

**Owner:** harmony-database-engineer
**Scope:** `tests/setup.ts`, `vitest.config.ts`, new `tests/globalSetup.ts`, `docker-compose.yml`
**Worktree:** `agent/harmony-database-engineer/HARMONY-011`
**Dependencies:** none, but must not run concurrently with R-03 if R-03 touches compose

### Change

1. Provision `harmony_test` database and `test` role locally so the URL already set at
   `tests/setup.ts:13` stops being a lie. Additive only — `harmony` untouched.
2. Add a vitest `globalSetup` that probes connectivity and **fails the run loudly** when
   the test database is unreachable. Today the suite is green while 964 auth failures are
   recorded, which is the actual defect.
3. Correct the false comment at `tests/setup.ts:4-7`
   ("Nilai-nilai ini tidak pernah dipakai untuk koneksi nyata"). It is what let this drift
   for four days.
4. Decide and document whether `harmony_test` gets schema via `prisma migrate deploy`
   (consistent with production) or `db push` (faster, drift risk). Prefer `migrate deploy`.

### Explicitly not doing

- No test-container dependency (`testcontainers` would be a new package)
- No running tests against `harmony` with rollback — rejected outright in the triage
  report as production-data risk
- No silent `describe.skipIf` without a documented, reported reason

### Acceptance criteria

- `npm run test` connects to `harmony_test` and the Postgres log records **zero** new
  `user "test"` auth failures for the duration of the run.
- Removing the test database makes the run **fail with a clear message**, not pass
  silently. This is the regression test for the real defect.
- `harmony` is untouched: 16 tables, 20 migrations, before and after.
- No new package in `package.json`.

---

## 5. R-03 — Disk reclaim (F-03)

**Owner:** harmony-devops-engineer (execution needs operator-approved root)
**Scope:** host filesystem only, no repo files
**Dependencies:** none
**Target:** `df` `Use%` ≤ 80%, i.e. reclaim ~4.0 G minimum

### Safe set only — no RISKY item needed

| Step | Reclaims | Command |
|---|---|---|
| 1. BuildKit cache | 2.406 G | `docker buildx prune --all --force` |
| 2. `/tmp/opencode` (verify idle first) | 953 M | `rm -rf /tmp/opencode/*` |
| 3. `/home/flowpa/.cache` stale subdirs only | ~1.2 G | inspect `du -xhd1`, remove stale subdirs |
| 4. Next.js webpack cache | 156 M | `rm -rf /home/flowpa/musicbot/dashboard/.next/cache` |
| **Total** | **~4.7 G** | |

### Not touching

- `/root/.cache` (1.1 G) — RISKY, root-owned, could hold active package-manager state
- Dormant project `node_modules` (~2.9 G) — RISKY, requires confirming each repo is dormant
- `/home/flowpa/.hermes` (7.3 G) — agent data and history, needs owner approval, not a
  generic cleanup
- Docker images, volumes, container logs — not needed, and logs are 6 MB total
- **No `docker system prune -a`.** It would remove images the stack needs and is not
  required for the target.

### Verification before each deletion

1. Confirm nothing is actively using the path (`lsof`, `fuser`, process check).
2. Record the size before removal.
3. Remove only the specific path, never a parent that contains anything else.
4. `df -h /` after each step, and again at the end.

### Acceptance criteria

- `df -h /` reports `Use%` ≤ 80%.
- The five containers are still running and healthy afterward (`docker ps` + health).
- A written record of exactly what was removed and how much each step reclaimed.
- No volume deleted. No image removed that a running container references.

---

## 6. R-04 — DNS resolver (F-02a)

**Owner:** harmony-devops-engineer
**Scope:** `/etc/docker/daemon.json` (new file), docker daemon restart
**Dependencies:** **requires a maintenance window and explicit operator approval**
**Risk:** restarts every container on the host

### Change

Create `/etc/docker/daemon.json` (verified not to exist, so purely additive):

```json
{
  "dns": ["1.1.1.1", "9.9.9.9"]
}
```

Then `systemctl restart docker`.

Two resolvers, not one, so a single upstream outage does not recreate the single point of
failure this fixes. Public resolvers measured reachable from this host: 1.1.1.1 18.2 ms,
9.9.9.9 19.5 ms, 8.8.8.8 32.7 ms.

### Why not the alternatives

- **Adding a second nameserver to `/etc/resolv.conf`** — PVE regenerates that file between
  its `BEGIN PVE`/`END PVE` markers, so the line silently disappears. Also glibc only
  consults the second server after the first exhausts ~10 s, which restores success but
  not latency.
- **Installing dnsmasq/unbound** — the right long-term answer, but it installs a package
  that is currently absent and adds a service with its own failure mode. Do it as a
  follow-on, not as the first move.
- **App-side retry only** — leaves Lavalink (Java) and every future service exposed, and
  each retry can still cost ~10 s of glibc timeout before firing.

### Rollback

Delete `/etc/docker/daemon.json` and `systemctl restart docker`. Containers return to the
current behaviour immediately.

### Acceptance criteria

- `docker exec harmony-bot getent hosts discord.com` resolves.
- `docker inspect` shows the new `Dns` values in `HostConfig`.
- All five containers healthy after the restart.
- A 300-query cold-path test against the container resolver shows a drop rate
  **materially below the current 4.33%** — target 0%.
- Written confirmation of the maintenance window start and end.

---

## 7. R-05 — Log rotation and retention (prevents F-03 regrowth)

**Owner:** harmony-devops-engineer
**Scope:** `docker-compose.yml` (`logging:` blocks) or `/etc/docker/daemon.json`
**Dependencies:** coordinate with R-04, same file if done at daemon level

### Why

Lavalink's container log grows **~2.2 GB/year** from 2 lines per 10 s healthcheck. There is
**no `logging:` block anywhere in `docker-compose.yml`**, so the default `json-file` driver
applies with no `max-size` and no `max-file` — unbounded. Without this, R-03 is temporary.

### Change

Add to each service in `docker-compose.yml`, or set once at daemon level in
`/etc/docker/daemon.json`:

```yaml
logging:
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"
```

Daemon level is fewer lines and covers future services; compose level is more explicit and
survives a daemon.json reset. Prefer compose level for the six known services, since
`daemon.json` is also being touched by R-04 and keeping concerns separate makes rollback
cleaner.

### Also consider

- Lavalink request logging is the source of the volume. Check whether
  `lavalink/application.yml` request-logging level can be reduced without losing the
  signals the audit used. **Do not change it as part of this item** — it is a config
  change with observability consequences and belongs in its own task.
- A scheduled `docker buildx prune --filter until=168h` so the 2.4 G cache does not
  re-accumulate.
- A retention policy for `/home/flowpa/.hermes/cache` (3.8 G, no visible retention).
- `/tmp` aging via `systemd-tmpfiles`.

### Acceptance criteria

- `docker inspect` on each container shows `LogConfig.Type=json-file` with
  `max-size=10m`, `max-file=3`.
- After 24 h, no container log file exceeds 10 MB.
- The six services still start cleanly with the new config.

---

## 8. R-06 — Withdraw F-04 (documentation)

**Owner:** harmony-documentation-engineer
**Scope:** `agent/reports/PRE_DEVELOPMENT_AUDIT.md`
**Dependencies:** none
**Size:** one table row

Replace the F-04 row with:

> **F-04 — WITHDRAWN (non-finding).** Lavalink `/metrics` returns 404 by design:
> `lavalink/application.yml:171-174` sets `metrics.prometheus.enabled: false`, unchanged
> since the initial commit. No consumer exists anywhere (no prometheus/grafana/exporter
> service, no `prom-client`, no scrape config, no host binary, no timer). The 404s were
> this audit's own probe. The observability surface in this architecture is the bot's own
> `GET /metrics` on `HEALTH_PORT` (24 Prometheus series, verified HTTP 200), which covers
> all four PRD §11 numbers.

Also add a one-line rule to the audit's method section: **do not probe Lavalink port 2333
`/metrics`** — it is the sole source of the two `PageNotFound` warnings and adds nothing.

### Acceptance criteria

- F-04 no longer appears as an open finding in the audit report.
- The replacement note names the config line and the reason.
- No other finding's severity or text changes.

---

## 9. R-07 — Read-only Docker access for agents (F-05)

**Owner:** harmony-security-engineer (design), harmony-devops-engineer (deploy)
**Scope:** new compose service or systemd unit, `DOCKER_HOST` for agent sessions
**Dependencies:** **explicit operator approval.** Adds a new component.
**Size:** one service definition + one env var

### Design

`tecnativa/docker-socket-proxy` pinned by digest, `POST=0` as the master read-only switch,
GET allowlist only, bound to a **dedicated unix socket** (preferred) or `127.0.0.1` only:

```
POST=0
PING=1
VERSION=1
INFO=1
CONTAINERS=1      # also governs /containers/{id}/logs — no LOGS variable exists
IMAGES=1
VOLUMES=1
NETWORKS=1
EVENTS=0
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
```

Mount `/var/run/docker.sock` read-only into the proxy. Agents set
`DOCKER_HOST=unix:///run/docker-proxy/docker.sock`.

### Staged rollout

1. Deploy with `CONTAINERS=1, INFO=1, VERSION=1, PING=1` only.
2. Run the standard audit workflow through it. Confirm every read still works.
3. Add `IMAGES`, `VOLUMES`, `NETWORKS` only if inventory queries are actually used.
4. **Negative test before handing it to the fleet:** `docker run` and `docker stop` through
   `DOCKER_HOST` must return 403. If either succeeds, stop and fix the allowlist.

### Non-negotiable conditions

- `docker` group membership stays **empty**. Adding anyone silently recreates root
  equivalence and bypasses the proxy.
- Never bind to a routable interface. Upstream has no TLS support and warns against public
  exposure.
- Pin the image by digest, not `latest`.
- Redaction rules from the triage report §6 apply to every agent using this endpoint:
  never print env values, treat logs as PII, filter `docker inspect` with `--format`.

### Residual risk accepted with this design

`docker inspect` exposes `DISCORD_TOKEN`, `POSTGRES_PASSWORD`, `LAVALINK_PASSWORD` in
plaintext, and `docker logs` contains user IDs, guild IDs, and track names. The proxy
prevents host compromise; it does not prevent information disclosure. This is a documented,
accepted trade-off, mitigated by the redaction rules and by keeping the socket local.

### Acceptance criteria

- `docker ps`, `docker inspect`, `docker logs`, `docker compose ps` work through the proxy.
- `docker run`, `docker stop`, `docker rm`, `docker exec`, `docker build` all return 403.
- `docker` group still has zero members.
- `flowpa` still cannot reach `/var/run/docker.sock` directly.
- The proxy listens only on the chosen unix socket or `127.0.0.1`.

---

## 10. Approval gates

| Item | Needs approval? | Why |
|---|---|---|
| R-00 credential rotation | No — do it now | Active exposure, operator-only |
| R-01 dashboard retry | Yes — code change | Standard review gate |
| R-02 test database | Yes — code change | Adds a database and a test harness file |
| R-03 disk reclaim | Yes — destructive on host | Deletes data, even if regenerable |
| R-04 Docker `--dns` | Yes — **and a maintenance window** | Restarts every container |
| R-05 log rotation | Yes | Changes compose or daemon config |
| R-06 withdraw F-04 | Yes — trivial | Doc edit, no risk |
| R-07 socket proxy | Yes — **new component** | Adds a service with socket access |

---

## 11. What this plan deliberately does not do

- It does not add a dependency. Every item uses what is already installed.
- It does not touch the `-Xmx1G` Lavalink heap, Redis `maxmemory`, or any runtime limit
  without measurement (those belong to HARMONY-032).
- It does not change Lavalink request-logging level as part of log rotation — that is a
  separate observability decision.
- It does not delete `/home/flowpa/.hermes` or any agent history.
- It does not run `docker system prune -a`.
- It does not provision anything against `harmony` production data.
- It does not touch `main`, and it does not deploy.

---

## 12. Stop point

Planning complete. Nothing executed. Awaiting operator approval before implementation
phase.

Per-item evidence, root causes, and the full option analysis are in
`agent/reports/FINDING_TRIAGE_REPORT.md`. This plan is the executable summary of that
report and inherits its constraints.
