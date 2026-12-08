# RELAY DRY-RUN REPORT — HARMONY-RELAY-TEST-001

| Field | Value |
| --- | --- |
| TASK ID | HARMONY-RELAY-TEST-001 |
| AGENT | `harmony-orchestrator` (publisher) with `harmony-product-manager` (specialist) |
| OBJECTIVE | Prove one end-to-end relay: Orchestrator -> Kanban -> Specialist -> Notifier -> Discord thread |
| BASELINE COMMIT | `e4daeb0` (`fix/ci-lint-config`) |
| FILES MODIFIED | `agent/reports/RELAY_DRY_RUN_REPORT.md` (this file). Relay documentation from R-10/R-11: `agent/GLOBAL_CONTRACT.md`, `agent/RELAY_TEMPLATE.md`, `agent/plans/AGENT_COMMUNICATION_RELAY.md` |
| VERDICT | **PASS** for relay transport (C1-C4, C6, dedup, routing, artifact delivery). **PARTIAL** for C5 template conformance. **BLOCKED** for assignment-start notification (R-13 deferred). |

Status vocabulary: PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is never PASS.

---

## 1. Scope and method

One task, one specialist, one Discord thread. The specialist was read-only. No source
code was changed, no container was touched, no credential was given to the child, and
no Hermes core file was modified.

Evidence sources:

- Kanban board `default`, DB `~/.hermes/kanban.db`, task `t_1f3d0bfc`.
- Gateway log `~/.hermes/logs/gateway.log`.
- Discord API reads of thread `1578267183589625978` (02-PRODUCT-MANAGER).
- Child report `agent/reports/HARMONY-RELAY-TEST-001.md`.

The earlier orchestrator turn could not see the notifier message in the log because
the notifier logs at DEBUG. The message was verified afterwards through the Discord
API. That is new evidence, not a repeat of the test.

---

## 2. Evidence

### 2.1 Task lifecycle

| Fact | Value |
| --- | --- |
| Task | `t_1f3d0bfc` |
| Title | `HARMONY-RELAY-TEST-001 - roadmap vs PRD consistency audit` |
| Assignee | `harmony-product-manager` |
| Created | 2026-12-04T18:02:07Z |
| Claimed / spawned | 18:02:16Z, run 1 |
| Completed | 2026-12-04T18:11:51Z |
| Events | 18 |
| Worker result | exit code 0 |
| Child report | `agent/reports/HARMONY-RELAY-TEST-001.md`, 680 lines, 35,487 bytes |
| Delegation | `deleg_8dd40fdf`, 382.09s, child `sa-0-1a535d47` |

The worker wrote only the report file. The task summary records the FAIL verdict on
roadmap/PRD consistency, which is the specialist's finding, not a relay failure.

### 2.2 Subscription and cursor

The first subscription was created without `--thread-id`. It stored an empty
`thread_id` and started at event 6. That row could not pass the thread-scoped route
gate.

Recovery:

1. Unsubscribed the malformed row.
2. Re-subscribed with `--thread-id 1578267183589625978`,
   `--notifier-profile harmony-product-manager`, parent channel
   `1578240221827309568`, guild `1430172762923733095`.
3. Rewound the cursor from 6 to 17 so the already-recorded `completed` event could
   be claimed.

Final subscription row:

| Field | Value |
| --- | --- |
| Task | `t_1f3d0bfc` |
| Platform | `discord` |
| Chat / thread | `1578267183589625978` / `1578267183589625978` |
| Chat type | `thread` |
| Notifier profile | `harmony-product-manager` |
| Delivery mode | `notify` |
| `last_event_id` | 18 |
| `last_ping_event_id` | 17 |

### 2.3 Delivery

| Fact | Value |
| --- | --- |
| Notifier message | `1578480161383256068` |
| Timestamp | 2026-12-04T18:36:37.217Z |
| Thread | `1578267183589625978` (02-PRODUCT-MANAGER) |
| Opening line | `✔ [default] @harmony-product-manager Kanban t_1f3d0bfc done — HARMONY-RELAY-TEST-001 - roadmap vs PRD consistency audit` |
| Artifact message | `1578480164956938246` |
| Attachment | `HARMONY-RELAY-TEST-001.md`, 35,487 bytes |

The notifier delivered exactly one completion message for event 17. The artifact was
uploaded as a second message. No duplicate completion message was observed.

Discord links:

- <https://discord.com/channels/1430172762923733095/1578267183589625978/1578480161383256068>
- <https://discord.com/channels/1430172762923733095/1578267183589625978/1578480164956938246>

---

## 3. Acceptance criteria

| Criterion | Status | Evidence |
| --- | --- | --- |
| C1 Task identity: `task_id` is the HARMONY Task ID | **PASS** | `t_1f3d0bfc` is the Kanban primary key; the body carries `HARMONY-RELAY-TEST-001`. |
| C2 Assignment: task created and thread subscribed | **PASS** | Task created for `harmony-product-manager`; final subscription row is correct. |
| C3 Execution: `delegate_task` runs the specialist | **PASS** | `deleg_8dd40fdf`, 382.09s, child report written. |
| C4 Publication: notifier delivers the terminal event | **PASS** | Completion message and report attachment present in the correct thread. |
| C5 Relay writer: render the mandatory template | **PARTIAL / FAIL** | The built-in notifier format was delivered, not the §5.3 template. See §4.1. |
| C6 Security: no credential to child, no core change | **PASS** | Child was read-only and had no Discord token; no Hermes core file changed. |
| Dedup: one delivery per event | **PASS** | `last_ping_event_id=17`, one completion message; cursor advanced to 18. |
| Route and ownership | **PASS** | Thread matches the `harmony-product-manager` route; notifier profile matches. |
| Visual Discord verification | **PASS** | Verified via Discord API, not inferred from logs. |
| Assignment-start notification | **BLOCKED** | R-13 was deferred; `claimed` is not in `TERMINAL_KINDS`. |
| Report persistence | **PASS** | Report written to the repo path, not only to the ephemeral scratch workspace. |

---

## 4. Deviations and risks

### 4.1 C5 template not implemented

The delivered message uses the built-in notifier format:

```
✔ [default] @harmony-product-manager Kanban t_1f3d0bfc done — ...
```

The approved `agent/RELAY_TEMPLATE.md` requires:

```
**[HARMONY-RELAY-TEST-001]** ✅ completed
Agent: harmony-product-manager
Baseline: e4daeb0
Files: ...
Tests: ...
---
<summary, max 1200 chars>
---
Full report: agent/reports/HARMONY-RELAY-TEST-001.md
```

Consequences:

- The board slug `[default]` appears instead of the Task ID first.
- The summary is truncated at Discord's 2000-character limit without the required
  truncation footer.
- The result is still readable and contains the task ID in the body, but it does not
  satisfy the mandatory template.

This is a template/format gap, not a transport failure.

### 4.2 Subscription preflight

The first subscription omitted `--thread-id`. The route gate refused it, and the
`completed` event was initially missed. Re-subscribing and rewinding the cursor
recovered it. The procedure must require both `--thread-id` and
`--notifier-profile` on every subscription; omitting either can silently lose the
first terminal event.

### 4.3 Observability

The notifier logs delivery at DEBUG. The orchestrator could not confirm delivery from
`gateway.log` at INFO level. Visual confirmation required the Discord API. A single
INFO line per delivery, or a notifier health probe, would make this verifiable
without reading the target channel.

### 4.4 Assignment announcement

R-13 is still an operator decision. As a result, the specialist thread receives the
completion message but no assignment-start message. This is documented as BLOCKED,
not silently treated as covered.

### 4.5 Scratch workspace

`t_1f3d0bfc` used a scratch workspace, which is ephemeral. The report survived because
the child wrote to the repository path. Tasks that write only inside the workspace
will lose their output when the task completes.

---

## 5. Security impact

PASS.

- The specialist child had no Discord token and could not call `send_message`.
- The child was read-only: no source change, no container change, no credential read.
- No token, secret, or `.env` content appears in this report or in the delivered
  messages.
- No Hermes core file was modified.

---

## 6. Performance impact

Not benchmarked. One task, one child, one completion message, and one attachment in
575 seconds of wall time. The notifier added no measurable load. No claim beyond the
observed single run is made.

---

## 7. Recommendation

1. **Accept C1-C4 and C6 as PASS.** The transport works end to end, including
   artifact delivery.
2. **Decide C5.** Either adopt the built-in notifier format as the standard and
   update `RELAY_TEMPLATE.md`, or implement the formatter before claiming template
   conformance. Do not mark C5 PASS without one of those changes.
3. **Make the subscription preflight mandatory:** `--thread-id` and
   `--notifier-profile` are required, not optional.
4. **Add notifier observability:** one INFO line per delivered event, or a health
   probe that can be checked without reading Discord.
5. **Keep R-13 deferred** until the operator chooses Option 1 or Option 2. Document
   assignment-start notification as not covered.
6. **Use a persistent workspace** for tasks whose only output would otherwise live in
   the scratch workspace.

---

## 8. Final status

| Area | Status |
| --- | --- |
| Relay transport | **PASS** |
| Template conformance (C5) | **PARTIAL / FAIL** |
| Assignment-start notification (R-13) | **BLOCKED** |
| Security | **PASS** |
| Dedup and routing | **PASS** |

No source code was changed. This report is uncommitted.
