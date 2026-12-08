# HARMONY-012 — dashboard `discord.com` EAI_AGAIN diagnosis

TASK ID: HARMONY-012 / t_1aec9328
AGENT: harmony-devops-engineer
OBJECTIVE: Read-only diagnosis of intermittent dashboard `discord.com` `EAI_AGAIN` (F-02): Docker DNS/resolver evidence, dashboard logs, reproduce or characterise failure. No container restart/recreate/mutation.
BASELINE COMMIT: `e4daeb0` (repo `git status --short` clean of tracked changes; `agent/` untracked as before).
FILES MODIFIED: `agent/reports/HARMONY-012.md` (new). Scratch probes only under kanban workspace: `dns_probe.py`, `dns_probe2.py`, `node_dns_probe.js`. No source, compose, resolver, or container file changed.

**VERDICT: PASS (diagnosis).** Historical root cause identified with file:line evidence and current DNS path characterised by direct probes. Sub-verdicts: container-log inspection **BLOCKED**; OAuth callback end-to-end **NOT TESTED**; path-MTU active probe **NOT TESTED**; app-side error contract still **FAIL** (owned by HARMONY-041, out of this task's scope).

## IMPLEMENTATION

Read-only investigation. No fix applied. No container mutated.

1. Historical evidence: `agent/reports/PRE_DEVELOPMENT_AUDIT.md:302` records **34** `EAI_AGAIN getaddrinfo` events from `docker logs harmony-dashboard`, first `2026-11-29T07:02Z`, last `2026-12-04T07:33Z`, with DNS correct at audit time (`162.159.135.232`). `agent/reports/FINDING_TRIAGE_REPORT.md:113-114` confirms two independent defects.
2. Infrastructure cause (historical): `FINDING_TRIAGE_REPORT.md:118-130` — host `/etc/resolv.conf` then had one nameserver `192.168.1.1`, no `options` line (glibc `timeout:5 attempts:2`), no local cache (`systemd-resolved` masked, `nscd` inactive, no dnsmasq/unbound). Measured cold-path loss `FINDING_TRIAGE_REPORT.md:135-143`: 13/300 dropped (4.33%), 16/200 at 10 s timeout (8.0%), EDNS0/4096 7/120 (5.8%); warm control 150/150 at p50 1.5 ms (`:143`, `:150-151`). No RCODE received on failures; glibc `EAI_AGAIN = -3` / libuv `UV_EAI_AGAIN (-3001)` mapping at `:153-158`; 0.28 failures/hour explained by 6.5/hour cold lookups at `:160-167`.
3. Application cause (still present): `dashboard/lib/discord.ts:53-81` — only 401/403/404 become `null` (`:72`), everything else throws (`:74`), 8 s `AbortController` (`:58`), `cache: 'no-store'` (`:69`), no retry/backoff. `exchangeCode` `dashboard/lib/discord.ts:148-153` same. `dashboard/app/api/auth/callback/route.ts:72-84` catches token exchange but `:86` calls `getCurrentUser` **outside** the try, so a post-code blip is a raw 500 after the code is consumed. `dashboard/app/guilds.ts:60-65` `Promise.all` rejects on first throw, skipping the `null` guard. `find dashboard/app -name error.tsx` → 0 boundaries. See `FINDING_TRIAGE_REPORT.md:190-238`.
4. Current resolver state changed after triage: `/etc/resolv.conf:1-4` now contains `search 1.1.1.1` / `nameserver 1.1.1.1` (stat mtime `2026-12-04T10:59:09Z`, size 72), not `192.168.1.1`. `/etc/docker/daemon.json` does **not** exist. `docker-compose.yml` has no `dns:` key in any service (`:18-224`); dashboard service at `:91-133` uses Docker defaults.
5. Container DNS read via `/proc` (no docker access needed): `next-server` PID 1661 and bot PID 2087 are container processes (`cwd /app/dashboard`, parents are `containerd-shim-runc-v2 -namespace moby`, start `2026-12-04T10:59:38Z`/`:48Z`). Their `/proc/<pid>/root/etc/resolv.conf:1-12` is Docker-generated: `nameserver 127.0.0.11` (`:5`), `search 1.1.1.1` (`:6`), `options ndots:0` (`:7`), `ExtServers: [1.1.1.1]` (`:10`), no overrides (`:11`). Containers were created **after** the host resolver change, so they forward to `1.1.1.1`, not the historically lossy `192.168.1.1`. Lavalink PID 962 root is not readable as `flowpa` (PermissionError).
6. Live reachability: `GET http://127.0.0.1:3000/api/health` → HTTP 200 in 0.033 s. `host discord.com` resolves 5 A records (`162.159.128.233`, `162.159.135.232`, `162.159.136.232`, `162.159.137.232`, `162.159.138.232`). Host `getaddrinfo('discord.com',443)` 20/20 success, p50 18.3 ms, max 20.5 ms.

## TESTS EXECUTED

All probes read-only, from this host, at `2026-12-05T23:4xZ`:

- Cold-path raw UDP DNS (RD=1, unique random qnames, 2 s socket timeout), script `dns_probe.py`: 40 queries to `1.1.1.1` → 40/40 answered (NXDOMAIN, p50 19.6 ms); 40 to legacy `192.168.1.1` → 40/40 answered (p50 19.4 ms); 20 to `9.9.9.9` → 20/20 **TIMEOUT**.
- Larger cold-path probe under `.discord.com` (script `dns_probe2.py`), 200 queries per EDNS setting to `1.1.1.1`: EDNS0/4096 → 200/200 answered (p50 21.3 ms, max 25.4 ms); EDNS0/1232 → 200/200 (p50 21.1 ms); no-EDNS → 200/200 (p50 21.1 ms). **0 drops in 600 queries** (upper 95% bound ≈ 0.5%, vs 4.33% historical).
- TCP DNS control: `host -T discord.com 1.1.1.1` succeeds; `host -T discord.com 9.9.9.9` times out.
- Node error-shape probe (`node_dns_probe.js`, `dns.setServers(['9.9.9.9'])`): returned `ETIMEOUT` after ~28 s (`queryA ETIMEOUT discord.com`). This is the c-ares path, **not** a reproduction of the logged glibc `EAI_AGAIN`; not used as evidence of root cause.
- Interface MTU: `ip -o link show` → `eth0`, `docker0`, `br-3b5aae175486`, all veths MTU 1500.
- Access checks: `docker ps` → `permission denied ... dial unix /var/run/docker.sock: connect: permission denied`; `ls /var/lib/docker/containers` → Permission denied; `sudo` binary absent; `id` = uid 1000(flowpa), groups 1000(flowpa),27(sudo) — no `docker` group.

## TEST RESULTS

| Item | Status | Evidence |
|---|---|---|
| Historical root cause (F-02a) identified | **PASS** | `FINDING_TRIAGE_REPORT.md:116-188`, `PRE_DEVELOPMENT_AUDIT.md:302` |
| Historical root cause (F-02b) still present | **PASS** | `dashboard/lib/discord.ts:53-81`, `:148-153`, `app/api/auth/callback/route.ts:72-87`, `app/guilds.ts:60-65` |
| Current DNS path characterised | **PASS** | `/etc/resolv.conf:1-4`, `/proc/1661/root/etc/resolv.conf:1-12`, probe output above |
| Current loss reproduced | **FAIL to reproduce** (no failure in 600 cold queries) | `dns_probe2.py` output; does not disprove intermittent historical loss |
| Dashboard container log inspection | **BLOCKED** | docker socket permission denied; `/var/lib/docker/containers` permission denied; historical counts only from `PRE_DEVELOPMENT_AUDIT.md:302` |
| OAuth callback end-to-end | **NOT TESTED** | needs a live authorization code and valid OAuth client; no credentials used or requested |
| MTU / PMTU active probe | **NOT TESTED** | `ping -M do` fails: `Operation not permitted` (no `cap_net_raw`); interface MTU 1500 observed only |
| Any container restart / resolver change / compose edit | **NOT DONE** | read-only scope honoured |

## SECURITY IMPACT

None. No token, secret, cookie, or `.env` value read or reported. Container env key names were listed once from `/proc/1661/environ` (names only, no values), then discarded; no secret included here. Queries used synthetic names only.

## PERFORMANCE IMPACT

None. 640 small UDP DNS queries, 20 `getaddrinfo` calls, one local HTTP GET. No production traffic generated against Discord API.

## RISKS

- Host resolver has **no fallback and no local cache**: one upstream (`1.1.1.1`). If it starts dropping cache-fill queries, the historical `EAI_AGAIN` class returns for every container and every runtime. Warm-path probes cannot prove the cold path is permanently fixed.
- `9.9.9.9` is currently unreachable from this host (UDP 20/20 and TCP timeouts), so `FINDING_REMEDIATION_PLAN.md:224-245` (R-04: `daemon.json` with `1.1.1.1` + `9.9.9.9`) is **stale as written**: it would add an unreachable second resolver and restart every container for no current DNS benefit. Containers already use `1.1.1.1` via Docker's embedded DNS.
- Application error contract `FINDING_TRIAGE_REPORT.md:190-238` still turns any single transport blip into a raw 500; infra change alone does not close F-02b. HARMONY-041 owns that fix.
- Container start time (`2026-12-04T10:59:38Z`) is later than the host resolver change; if containers are recreated after a future resolver regression they will inherit the bad upstream. No container state was inspected via docker API.

## BLOCKERS

- No Docker socket group membership and no `sudo` binary: `docker logs harmony-dashboard` and `docker inspect` remain operator-only. Container logs could not be re-read; historical log counts are cited from the prior audit, not re-verified here.
- No OAuth authorization code / client credentials: end-to-end callback not exercised. Residual risk documented instead.
- No `cap_net_raw`: active PMTU probe not possible.

## BRANCH

No branch. Diagnosis report only, written directly to untracked `agent/reports/` on baseline `e4daeb0`; no commit made.

## COMMIT

None.

## RECOMMENDATION

1. Record that F-02a's historically measured loss (192.168.1.1, 4.33%) is no longer on the current container path: host and containers now use 1.1.1.1 with 0/600 drops observed. Do **not** execute R-04 as written; ask the operator to re-measure container-side cold-path loss with a scoped read-only Docker path (HARMONY-013/044) before any daemon restart.
2. Before adding any second resolver, re-test reachability: `9.9.9.9` currently times out on UDP and TCP. Prefer a resolver verified reachable from this host.
3. Keep HARMONY-041 (one bounded `TypeError` retry + guard `getCurrentUser`) as the fix that removes user-visible 500s regardless of infra; it is independent of DNS.
4. Operator only: if a maintenance window is granted, add a local caching resolver with two verified upstreams; no agent action here.
