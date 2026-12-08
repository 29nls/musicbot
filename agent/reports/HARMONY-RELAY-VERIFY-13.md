# HARMONY-RELAY-VERIFY-13 — all-specialist notification verification

Task: 13 per-specialist Kanban verification cards (HARMONY-VERIFY-01..13)
Agent: harmony-orchestrator
Baseline commit: `e4daeb0` (`fix/ci-lint-config`)
Run window: 2026-12-05T23:14Z–23:36Z
Method: one blocked card per specialist, subscribed to that specialist's own Discord
thread with `--notifier-profile`, then promoted; the dispatcher spawned the assignee
profile, the worker self-completed, and the notifier delivered the completion event.

## Result: PASS — 13/13

| # | Profile | Kanban task | Completed event | Ping cursor | Thread | Message ID |
|---|---|---|---|---|---|---|
| 01 | harmony-product-manager | t_0ccd916f | 29 | 29 | 1578267183589625978 | 1578912953367793806 |
| 02 | harmony-system-architect | t_18c0d061 | 68 | 68 | 1578267185812611192 | 1578916480693575791 |
| 03 | harmony-music-engineer | t_38887fb5 | 86 | 86 | 1578267188089847858 | 1578916720326738013 |
| 04 | harmony-discord-engineer | t_4874f9ce | 87 | 87 | 1578267190707228783 | 1578916743462518885 |
| 05 | harmony-moderation-engineer | t_030f1093 | 102 | 102 | 1578267193492246630 | 1578916977647288333 |
| 06 | harmony-dashboard-engineer | t_2cba3c09 | 103 | 103 | 1578267196029804675 | 1578917007955599453 |
| 07 | harmony-database-engineer | t_d394ae3b | 117 | 117 | 1578267198567350414 | 1578917222502502553 |
| 08 | harmony-security-engineer | t_1422a6b5 | 118 | 118 | 1578267201641648209 | 1578917245432889355 |
| 09 | harmony-qa-engineer | t_494cb975 | 131 | 131 | 1578267204007501954 | 1578917479122477267 |
| 10 | harmony-devops-engineer | t_37f94b76 | 133 | 133 | 1578267206234538045 | 1578917502677815347 |
| 11 | harmony-performance-engineer | t_bb9c6a64 | 146 | 146 | 1578267362912764075 | 1578917739907514459 |
| 12 | harmony-research-engineer | t_0c39ed84 | 145 | 145 | 1578267365378887741 | 1578917743581859861 |
| 13 | harmony-documentation-engineer | t_d2fa3e4b | 69 | 69 | 1578267373432213514 | 1578916504852766731 |

Every message opens with
`✔ [default] @<profile> Kanban <task_id> done — HARMONY-VERIFY-<NN> - notification verification`,
so the Task ID is visible in the delivered text.

## Checks

| Criterion | Status | Evidence |
|---|---|---|
| Task per specialist | PASS | 13/13 cards, assignee matches profile |
| Route pin | PASS | `gateway.profile_routes` maps each thread to exactly one profile |
| Subscription | PASS | 13/13 rows with `chat_id = thread_id`, `chat_type=thread`, matching `notifier_profile`, `delivery_mode=notify`, guild/parent metadata |
| Single run per card | PASS | dispatcher-spawned worker; worker self-completed (no claimless orchestrator completion, no `--force`) |
| Completion event | PASS | one `completed` event per card |
| Own-thread delivery | PASS | Discord API read: exactly one verification message in each of the 13 threads |
| Task ID visible | PASS | title carries `HARMONY-VERIFY-<NN>`, message carries the Kanban task id |
| No duplicate | PASS | exactly 13 messages total, one per card; `last_ping_event_id` equals the completed event id on every subscription |
| No cross-thread | PASS | global scan of all 13 threads: each `HARMONY-VERIFY-<NN>` token appears only in its own thread |
| Cursor dedup | PASS | cursor advanced to the completed event on all 13; no replay after delivery |

## Notes

- Format is the built-in notifier format, not yet the C5 RELAY_TEMPLATE: C5/R-13 are
  installed but inactive until the gateway maintenance-window restart.
- No specialist child received a Discord token; delivery was exclusively gateway-side.
- This run also proved the corrected ownership model: dispatcher worker owns completion.
