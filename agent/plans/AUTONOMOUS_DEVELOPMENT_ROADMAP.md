# AUTONOMOUS DEVELOPMENT ROADMAP — HARMONY

Task ID: HARMONY-003
Agent: harmony-orchestrator
Baseline commit: `e4daeb0` (`fix/ci-lint-config`)
Created: 2026-12-04T07:45Z
Input: `agent/reports/PRE_DEVELOPMENT_AUDIT.md` (verified baseline)

Status vocabulary: PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is never PASS.

---

## 1. Starting conditions (verified, not assumed)

From the pre-development audit, all runtime dependencies are up:

| Dependency | State | Health | Notes |
|---|---|---|---|
| Redis 7.4.12 | running | healthy | internal `harmony_default` only |
| Lavalink 4.2.2 | running | healthy | internal only, auth enforced (401 without password) |
| PostgreSQL 16.16 | running | healthy | 20 migrations applied, 16 tables |
| Bot | running | healthy | `/ready`: gateway/lavalink/database all ok |
| Dashboard | running | healthy | `/api/health`: database ok, sharedStore ok |

Consequence for planning: playback and OAuth end-to-end work is **unblocked** at the
infrastructure level. It is no longer correct to cite "Redis and Lavalink are down" as a
blocker. The real blockers are now F-01 through F-05 in the audit.

---

## 2. Phase 0 — Clear the blockers (do first, nothing else starts)

These are small and they gate everything after them.

| Task | Owner | Scope | Acceptance criteria |
|---|---|---|---|
| HARMONY-010 | harmony-devops-engineer | Fix host disk pressure (F-03, 89% full). Report what can be reclaimed read-only before deleting anything. | `df -h /` under 80%, and a written list of what was removed and why |
| HARMONY-011 | harmony-database-engineer | Diagnose the 964 `user "test"` auth failures (F-01). Decide: real test database, or explicit skip. | Either `harmony_test` role/database exists and `npm run test` connects, or tests are marked skipped with a documented reason. No silent failures. |
| HARMONY-012 | harmony-devops-engineer | Diagnose intermittent `discord.com` `EAI_AGAIN` in the dashboard (F-02). Check Docker DNS, upstream resolver, MTU. | Root cause identified with evidence; OAuth callback succeeds end to end or the residual risk is documented |
| HARMONY-013 | harmony-security-engineer | Propose a scoped read-only Docker path for agents (F-05). Do not implement without operator approval. | Written proposal: group membership + socket proxy or equivalent, with blast radius analysis |

Rule for Phase 0: no source code changes. These are environment and test-harness tasks.
Each reports PASS, FAIL, or BLOCKED with evidence.

---

## 3. Phase 1 — Establish the verification baseline

Nothing can be called done before there is a repeatable gate.

| Task | Owner | Scope | Acceptance criteria |
|---|---|---|---|
| HARMONY-020 | harmony-qa-engineer | Run `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` on `e4daeb0`. Record exact pass/fail counts. | Four commands run, real output captured, failures listed with file and line |
| HARMONY-021 | harmony-qa-engineer | Repair or explicitly quarantine failing checks from HARMONY-020. Never delete a test to go green. | Suite is green or the quarantine list is documented and approved |
| HARMONY-022 | harmony-system-architect | Map the module boundaries that Phase 2 will touch: bot core, dashboard, Prisma schema, Lavalink adapter. | Written map with file paths and coupling notes; no code changes |

Gate: Phase 2 does not start until HARMONY-021 is PASS.

---

## 4. Phase 2 — Reliability work on the playback path

The audit surfaced two real failure classes in the bot log: transient
`googlevideo.com` DNS failures and YouTube `403` on yt-dlp streams. Both currently
degrade gracefully, but neither is instrumented.

| Task | Owner | Scope | Acceptance criteria |
|---|---|---|---|
| HARMONY-030 | harmony-music-engineer | Classify playback failures in the bot: DNS vs 403 vs source unsupported vs queue empty. Add structured logging only. | Each failure class appears with a distinct log field; a failing track test proves the classification |
| HARMONY-031 | harmony-music-engineer | Evaluate whether the yt-dlp path should retry on 403 before falling through to the next track. Decide with data, do not just add retries. | Written decision with the observed 403 rate from logs |
| HARMONY-032 | harmony-performance-engineer | Measure Lavalink under the current 3 players / 0 playing state, then under a synthetic load. Report heap headroom (currently 108 MB used of 1024 MB reservable). | Numbers reported; recommendation on `-Xmx1G` either way |

Note: `-Xmx1G` is currently set in compose. Do not change it without HARMONY-032 data.

---

## 5. Phase 3 — Dashboard and OAuth hardening

| Task | Owner | Scope | Acceptance criteria |
|---|---|---|---|
| HARMONY-040 | harmony-security-engineer | Audit Discord OAuth2 flow in the dashboard: state parameter, redirect URI pinning, session handling. | Findings written; CRITICAL findings reported before any other Phase 3 work continues |
| HARMONY-041 | harmony-dashboard-engineer | Fix whatever HARMONY-040 marks CRITICAL or HIGH. | Regression test per fix |
| HARMONY-042 | harmony-dashboard-engineer | Accessibility pass on dashboard surfaces per `DESIGN.md` and the antislop delivery gate. | Delivery gate PASS/FAIL per item with concrete evidence |

---

## 6. Phase 4 — Data integrity

| Task | Owner | Scope | Acceptance criteria |
|---|---|---|---|
| HARMONY-050 | harmony-database-engineer | Review the 16 tables and 20 migrations for missing indexes on hot query paths. | Index recommendations with query evidence, not guesses |
| HARMONY-051 | harmony-database-engineer | Verify Redis key TTLs and eviction behaviour. `maxmemory` is currently `0` (unlimited). | Written decision on a memory ceiling, or documented reason to leave it unlimited |
| HARMONY-052 | harmony-database-engineer | Confirm the retention sweep job actually deletes what it claims. | Test proving deletion happens, or a documented bug |

---

## 7. Phase 5 — Operational durability

| Task | Owner | Scope | Acceptance criteria |
|---|---|---|---|
| HARMONY-060 | harmony-devops-engineer | Verify a container restart recovers cleanly. Note: restarting containers requires operator approval, it is not an agent action. | Written restart procedure with expected health transitions |
| HARMONY-061 | harmony-devops-engineer | Document the backup and restore path for `harmony_postgres_data` and `harmony_redis_data`. | Procedure a second person can follow without asking questions |
| HARMONY-062 | harmony-research-engineer | Track upstream: Lavalink 4.2.2, lavaplayer 2.2.6, yt-dlp minimum version, youtube-plugin 1.18.2. | Current versions vs latest, with advisory status |

---

## 8. Standing rules for every phase

1. One file, one owner, one worktree. Branch `agent/<agent-name>/<task-id>`.
2. No direct commits to `main`. No production deploy. No production migration.
3. No new dependency without an evaluation note.
4. Never delete a failing test to make a build green.
5. Every report uses PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is not PASS.
6. Container-mutating actions (restart, stop, recreate, remove, prune) are operator
   actions, not agent actions. Agents may read; agents may not mutate the stack.
7. Never classify a service as down from host port state. Use container state, health,
   or application evidence.
8. No credential value in any report, log, or chat message.

---

## 9. Ordering summary

```
Phase 0 (blockers)  ->  Phase 1 (baseline gate)  ->  Phase 2 (playback)
                                                 ->  Phase 3 (dashboard/OAuth)
                                                 ->  Phase 4 (data)
                                                 ->  Phase 5 (operations)
```

Phase 1 is a hard gate. Phases 2 through 5 may run in parallel after it, subject to file
ownership being disjoint.

---

## 10. What this roadmap deliberately does not do

- It does not schedule new features. Reliability and correctness first.
- It does not add abstractions, config knobs, or dependencies.
- It does not touch `-Xmx1G`, Redis `maxmemory`, or any runtime limit without measurement.
- It does not change container configuration without operator approval.
