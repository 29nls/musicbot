# HARMONY-AUDIT-MUSIC-001 — voice close, lease, interaction, DNS

TASK ID: HARMONY-AUDIT-MUSIC-001
AGENT: harmony-orchestrator
OBJECTIVE: Root-cause the four symptoms in the live stack report (voice close `4006`,
`PlayerOwnedElsewhereError`, `EAI_AGAIN` -> `10062`, `/247` false "already there") and apply
the approved P0/P1/P2 remediation.
BASELINE COMMIT: `27323c5`
BRANCH: `fix/ci-lint-config`
COMMITS: `c106610` (code), `5964467` (alert docs)

## Evidence at audit time (2026-12-08, read-only)

| Probe | Result |
|---|---|
| Redis `172.18.0.2:6379` | `PING +PONG`, `redis_version:7.4.12`, `aof_enabled:1`, `aof_last_bgrewrite_status:ok` |
| `harmony:player-owner:*` | 3 keys, all owned by `77884bb1-…`, PTTL rising across samples (heartbeat alive) |
| Lavalink `172.18.0.3:2333/v4/info` | `version 4.2.2`; plugins lavasrc, youtube, soundy |
| Lavalink `/v4/stats` | `players=3`, `playingPlayers=1` |
| Bot `/ready` | gateway true, lavalink true, database ok, guildCount 4, latency 4 ms |
| Bot process | single `node dist/index.js`, `DISCORD_MAX_SHARDS=1`, `SHARD_LIST=0` |
| Container DNS | `nameserver 127.0.0.11`, ext server `1.1.1.1`, no cache |
| Host DNS | 5/5 `discord.com` lookups succeeded |

Two separate Redis instances exist (`172.18.0.2` used by Harmony, `172.21.0.2` belonging to
another stack). No split-brain for Harmony.

## Findings and fixes

### 1. `4006` left a dead voice session (FAIL -> fixed)

`handleVoiceClosed` cleared `currents` but never removed `manager.players` / `manager.connections`.
Shoukaku keeps the entry with the old `channelId`, so `botVoiceChannelId()` reported a live channel,
`planStay()` returned `stay`, `/247 join` answered "already there", and `/play` reused the dead player
through `ensurePlayer`'s same-channel early return.

Fix (`src/modules/music/musicService.ts`):
- capture `channelId`, then `leaveVoiceChannel()`.
- rejoin with backoff for `4006`/`4009` only; never `4014` (missing privileged intent).
- `hasLiveSession()` checks `connection.state === Constants.State.CONNECTED`.
- `.catch()` on the `closed` listener.
- `stopReconnectTimer()` + `reconnectAttempts.clear()` in `shutdown()`.

### 2. Lease race and non-atomic release (FAIL -> fixed)

- `claim()` returned `foreign` when the CAS lost and the follow-up `get()` saw `null` (key expired
  between the two commands). The caller then threw `PlayerOwnedElsewhereError` with `ownerId: null`,
  and the guild could not be reclaimed. Now retried once.
- `release()` did GET-then-DELETE, so an ex-owner could delete the new owner's lease. Now
  `deleteIf` (Lua `GET`+`DEL`) on Redis and an equivalent path on the memory store.
- `renewOwnership()` had no `try/catch`; a store blip became an unhandled rejection and the lease
  silently expired.
- Bug found by the new test: a Redis client that answers `EVAL` with `nil` yields
  `Number(null) === 0`, so a successful delete was reported as `false`. `null`/`undefined` is now
  treated as "unsupported" and falls back.

### 3. `10062` reply cascade (FAIL -> fixed)

`replyEphemeralError` protected `deleteReply()` but not `followUp()`; `handleMusicFailure` could throw
into the dispatcher, which then tried `reply`/`editReply` again.

Fix: `isInteractionGone()` (`10062`, `10008`, message text), non-throwing `replyEphemeralError`,
early return in `handleMusicFailure`, and the dispatcher skips the error reply before attempting it.

### 4. DNS retry (PASS application / BLOCKED infrastructure)

`src/utils/net.ts`: `fetchWithDnsRetry`, `isTransientNetworkError`, `networkErrorCode`. One retry,
`AbortError` excluded. Dashboard has an equivalent local helper (`dashboard/lib/discord.ts`) because
it must not import from `src/`; used by `discordRequest` and `exchangeCode`. The OAuth callback now
wraps `getCurrentUser` and returns `fail('token_failed')` instead of a raw 500.

The resolver itself is still a single upstream with no cache. That is `HARMONY-044` and needs a
maintenance window; it was not changed.

### 5. Observability

`harmony_voice_closed_total`, `harmony_voice_rejoined_total`, `harmony_player_contention_total`, plus
`harmony_fleet_*` variants. Alert rules added to `agent/plans/OPS-READINESS.md`.

## TESTS EXECUTED

```
npx tsc -p tsconfig.json --noEmit          PASS
npx tsc -p tsconfig.test.json --noEmit     PASS
npx eslint src tests                       PASS (0 errors, 0 warnings)
npx vitest run                             138 files, 2299 tests PASS
npm run build                              PASS
cd dashboard && npx tsc --noEmit           PASS
cd dashboard && npx eslint .               PASS
cd dashboard && npx vitest run             14 files, 177 tests PASS
cd dashboard && npm run build              PASS
```

New regression tests:
- `tests/musicVoiceClose.test.ts` — teardown, `planStay` becomes `join`, backoff, `4014` no rejoin,
  cached-channelId is not a live session.
- `tests/playerOwnership.test.ts` — expiry race, real contention, non-atomic release, `deleteIf`.
- `tests/kvStoreRedisLive.test.ts` — `deleteIf` through the fallback path.
- `tests/musicFailureInteractionGone.test.ts` — `isInteractionGone`, non-throwing failure reply,
  no second reply after `10062`.
- `tests/netRetry.test.ts`, `dashboard/tests/discordDnsRetry.test.ts` — one retry, no retry on
  non-network errors, bounded attempts.

## SECURITY IMPACT

No authz, credential, or dependency change. Retry is bounded to one attempt and only for transient
network errors.

## PERFORMANCE IMPACT

Reconnect sweep runs once per second and `unref()`s its timer; it exits as soon as the pending map is
empty. DNS retry adds at most 200 ms on a failed lookup.

## RISKS

- Automatic rejoin is unit-tested only; it has not been exercised against real Discord voice.
- The dashboard changes need a rebuild/restart to take effect.
- Resolver redundancy remains an operator task.

## DEPLOY (2026-12-09, operator-authorized)

- Rebuilt `harmony-bot:local` and `harmony-dashboard:local` from `c106610`; both recreated and report
  `healthy`.
- `docker compose exec bot node -e "…MusicService.prototype"` -> `hasLiveSession` present, so the
  running image is the patched one.
- `/ready` inside the container: gateway/lavalink/database ok; `voice.closed=0`, `voice.rejoined=0`,
  `playerContention=0`.
- `/metrics` exposes `harmony_voice_closed_total`, `harmony_voice_rejoined_total`,
  `harmony_player_contention_total` and the `harmony_fleet_*` variants.
- Old images and build cache pruned after the swap: 2.2 GB images + 4.9 GB cache reclaimed, host disk
  back to 69% used.

## BLOCKERS

- Real `4006` reproduction: needs a live voice session; the automated rejoin has not yet been
  exercised against Discord.

## RECOMMENDATION

1. Watch `harmony_voice_closed_total` vs `harmony_voice_rejoined_total` for 48 h. A rising
   `closed` with a flat `rejoined` means the backoff path is not completing; grab `docker compose
   logs bot | grep -E "voice|4006|4014"` with timestamps.
2. `HARMONY-044` is done as a compose-level `dns:` change (`3eab5cc`). No daemon restart was needed;
   only the two services were recreated.
3. `dist/` is writable by `flowpa` again; the earlier `chown` blocker is gone.
