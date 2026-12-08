# HARMONY-030 — Music playback bug fix

TASK ID: HARMONY-030
AGENT: harmony-orchestrator (integration); findings from harmony-music-engineer, harmony-system-architect, harmony-qa-engineer
OBJECTIVE: Root-cause analysis, fix, and regression-test music playback defects.
BASELINE COMMIT: `4dcea10`
BRANCH: `fix/ci-lint-config`
COMMITS: `a4b0471` (playback serialization + stale events), `1bd3d9c` (ownership fence, persisted queue mutations, shutdown drain), `cec9697` (stale-connection regression test)

## Fixed defects

### M1 — Concurrent `/play` lost a track (P1)
Evidence before fix: `musicService.ts:477` (`enqueue`) read `isPlaying()`, then awaited store + Lavalink + `startTrack`; two calls for the same guild both saw "idle", both started a track, the second silently replaced the first via `end/replaced`, while the first caller was told `started: true`.
Fix: per-guild promise chain (`withGuildLock`) around the decide-and-start section of `enqueue`, plus `skip`, `stop`, `disconnect`, and the track-end handler. Search/resolve stays outside the lock.

### M2 — Stale `end` advanced the queue twice (P1)
Evidence: `handleTrackEnd` read `currents` after awaiting, and only filtered `reason === 'replaced'`; a late `end` from a skipped track popped the next track and replaced it.
Fix: the handler ignores an `end` whose `track.encoded` no longer matches `currents`, and now runs under the same guild lock as `/skip`.

### M3 — Unhandled rejection on the `end` listener (P1)
Evidence: `player.on('end', () => void this.handleTrackEnd(...))` had no `.catch`, so a failing `playTrack` (node dropped) escaped as a process-level unhandled rejection.
Fix: `.catch` on the call and a second `.catch` around the locked section; failures are logged and the guild is no longer silently stranded.

### M4 — `closed` left a ghost current (P1)
Evidence: `player.on('closed')` only logged. `isPlaying()` stayed true, so later `/play` calls only appended to the queue, and `planStay` refused to move a dead connection.
Fix: `handleVoiceClosed()` clears `currents`, idle timer, filters and attached player, and rewrites the snapshot under the guild lock.

### M5 — Idle timer could fire mid-playback (P1)
Evidence: `scheduleIdleDisconnect` awaited `getConfig` and then armed `timer.start()` unconditionally; `handleIdle` disconnected without rechecking.
Fix: `enqueue` now cancels the idle timer before locking, `scheduleIdleDisconnect` re-checks `isPlaying()` after the config read, and `handleIdle` refuses to disconnect while a track is playing.

### M6 — Queue-loop attachments leaked on stop/disconnect (P2)
Evidence: `stop()` and `resetGuildState()` released queue + current but deleted `playedCycles` without releasing the tracks it held; in loop `queue` mode those files live only there.
Fix: both paths capture the cycle before deleting it and include those encodings in `attachments.release`.

### M7 — `loadFailed` end could be discarded (P1, found while testing M2)
Evidence: the stale-end guard would also drop `loadFailed` for a track that had already been superseded by `/skip`.
Fix: the guard exempts `reason === 'loadFailed'`, and the warning is wrapped so a logger failure cannot stall the queue.

## Files modified (cumulative)
- `src/index.ts` — sequential shutdown (music, then store/DB, then client)
- `src/modules/music/musicService.ts` — guild lock, stale-end guard, `closed` teardown, lease-loss teardown, snapshot delete fenced by owner, shutdown releases leases/snapshots
- `src/modules/music/ownership.ts` — renewal via CAS against own value; loss of renewal reports `foreign`
- `src/modules/music/sharedState.ts` — `mutateQueuePersisted()` reports `persisted`; CAS store failure is no longer reported as success
- `src/modules/music/attachments.ts` — TTL sweep skips registered paths; `registeredPaths` derived set
- `tests/musicPlaybackEvents.test.ts` (new, 6 tests), `tests/musicOwnershipTakeover.test.ts` (new, 2 tests)
- `tests/musicAttachments.test.ts` (+1 sweep test), `tests/bootstrapWiring.test.ts` (shutdown-order assertion), `tests/musicPlayerOwnership.test.ts` (+1 stale-connection test)

## Tests executed on the integrated tree
- `npx tsc -p tsconfig.json --noEmit && npx tsc -p tsconfig.test.json --noEmit` → exit 0
- `npx eslint src tests` → exit 0
- `npx vitest run` → 135 files, **2273 tests passed**, 0 failed
- New regression tests: `end/replaced` no advance; `end/finished` advances exactly once; stale `end` after `/skip` ignored; `end/loadFailed` advances; `closed` releases ghost current; two concurrent `/play` do not lose a track; lease takeover tears down the local player; renewal on own lease keeps playing; TTL sweep keeps registered queued file; shutdown stops music before closing store/DB; stale voice connection released before rejoin.

## Decisions made on the previously deferred items

Owner delegated the decision for the four deferred items. Each was decided, implemented, and tested:

1. **Ownership is a fencing boundary.** `renewOwnership()` now renews via compare-and-set against its own instance id; if renewal loses, the guild is treated as foreign and `teardownOrphan()` clears the local player, timers, filters, cycle history and snapshot, then leaves voice. The shared queue is deliberately *not* cleared: it belongs to the new owner. Rationale: leaving a zombie player running is the exact failure the lease exists to prevent, and every hot path now runs under the per-guild lock so the teardown cannot race `/skip` or `end`.
2. **Queue mutation must report persistence.** Added `mutateQueuePersisted()` returning `{ value, persisted }`. `mutateQueue()` keeps its old signature as a thin wrapper so existing callers are unaffected. `advanceToNext` uses the persisted variant: when the advance was not stored it still plays the track (playback must not stop because Redis hiccuped) but logs a warning and re-adds the track to the queue so the guild cannot lose an unplayed track. `add()` now returns `persisted` and enqueue warns when the leftover queue is local-only.
3. **TTL sweep is orphan-only.** `AttachmentStore` keeps a derived `registeredPaths` set; `sweep()` skips any path still registered, so a long-waiting queued attachment is never deleted by age. Registered files are removed by `release()` alone. This is the strict rule: no orphan retention heuristic was invented.
4. **Shutdown drains in order.** `src/index.ts` now stops work sources, then `stopMusic()` (which releases leases, deletes snapshots, clears timers), then closes the KV store and database, then destroys the Discord client. A regression test asserts music stops before the store closes.

Known remaining limits (documented, not silently skipped):
- `PlayerOwnership.release()` and `claim()` remain GET-then-write. Closing the window needs a conditional `DEL` in Redis (`EVAL`); the window is bounded by the 5-minute lease TTL and only lets one guild be briefly refused.
- Lease loss is detected on the 60s renewal tick, not synchronously at command time; a hot path that starts in that window is serialized but not ownership-checked.
- The whole ownership path is unit-tested against `MemoryKeyValueStore` only. Redis-backed multi-process behaviour is NOT TESTED in this environment (Redis down, no Docker as `flowpa`).

## Security / performance impact
No new network calls, no new dependencies, no configuration knobs. The lock is a `Map<string, Promise>` per guild and is deleted when it drains. Attachment release now covers cycle tracks, reducing file retention, not increasing it.

## Deploy
BLOCKED by instruction: no deploy, no restart, no production migration was performed.
