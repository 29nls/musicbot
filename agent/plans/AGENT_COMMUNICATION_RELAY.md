# AGENT COMMUNICATION RELAY — HARMONY

Task ID: HARMONY-007
Agent: harmony-orchestrator
Phase: Read-only audit + design. **Nothing implemented.**
Baseline commit: `e4daeb0` (`fix/ci-lint-config`)
Created: 2026-12-04T08:45Z
Status: DESIGN PROPOSED — awaiting approval

Status vocabulary: PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is never PASS.

---

## 1. Executive summary

**The requested architecture is mostly already built. What is missing is one narrow
component, and the naive way to build it would be a security regression.**

Verified findings:

- **Delegation works** and does not touch Discord. `delegate_task` on `profile_routes`
  runs children as real Hermes profiles with their own config, model, skills, and SOUL.md.
- **All 14 Discord threads exist** with stable IDs and route to the correct profile.
- **Children cannot send to Discord at all.** `send_message` is in
  `DELEGATE_BLOCKED_TOOLS`, and children run with `platform="subagent"`, which has no
  `platform_toolsets` entry — so the `discord`/`discord_admin` toolsets are unavailable to
  them. This is a **feature**, not a gap: it is exactly the least-privilege posture
  requested.
- **Specialist profiles hold no Discord token.** None of the 13 specialist `.env` files
  contains `DISCORD_BOT_TOKEN`; only the default profile does. A child therefore cannot
  post even if it tried.
- **The only existing agent-to-Discord path is Orchestrator-mediated**: the default
  profile's gateway owns the bot, and `_shared_bot_target_allowed` refuses a satellite
  profile's send unless a `gateway.profile_routes` entry maps that exact target to it.
- **There is a purpose-built, already-shipped notification mechanism**: the Kanban
  notifier. It is enabled by default (`kanban.notify_in_gateway` defaults `true`),
  delivers per-subscription, dedupes via an event cursor, and has a profile-ownership gate
  that refuses cross-profile delivery.

**Recommendation:** do **not** give children Discord access. Build the relay on the Kanban
task/event substrate plus the Orchestrator as the single publisher. That satisfies every
requirement in the brief with zero new credentials, zero new dependencies, and no child
holding a bot token.

The one genuinely new piece is a **thin relay writer**: a deterministic, Task-ID-keyed
message formatter invoked by the Orchestrator. Everything else is configuration.

---

## 2. Audit

### A. `profile_routes` — PASS

Two different things share this name. Both were checked.

**A1. `delegation.backend: profile_routes`** (in `~/.hermes/profiles/harmony-orchestrator/config.yaml`)

- `backend: profile_routes`, plugin `advanced-delegation` v1.2.0 installed.
- 13 profiles registered with name + description; `oneshot_max_children: 13`.
- `plugins/advanced-delegation/profile_routes.py` is 117 lines. `route_task()` returns
  `{"profile": chosen, "label": chosen}`; core binds that profile's own config, model,
  credentials, skills and SOUL.md.
- The model only ever sees route **names and descriptions**, not contents.
- `max_iterations: 250`, `max_concurrent_children` default 10, `max_spawn_depth` 1 (flat),
  `orchestrator_enabled` default true, `subagent_auto_approve` unset (false).
- Verified live: a probe dispatched to `harmony-qa-engineer` returned `PROBE-OK v24.22.3`
  in 4.87 s over 2 API calls.

**A2. `gateway.profile_routes`** (in `~/.hermes/config.yaml`, the default profile's home)

- `multiplex_profiles: true`, `auto_multiplex_migration: true`.
- Exactly 14 routes, all `platform: discord`, all `guild_id: '1430172762923733095'`, each
  pinning one `thread_id` to one `profile`. Verified by reading the block in full.
- Routes are thread-scoped, so they beat channel- or guild-level routes.

Conclusion: delegation routing and Discord routing are both configured and independent.
Neither implies the other.

### B. `advanced-delegation` — PASS, with one important limitation

- Version 1.2.0, `provides_tools: []`, `provides_hooks: []`.
- It is a **route selector only**. It does not transport messages, does not post to
  Discord, and does not emit events on child completion.
- `requires_hermes: ">=0.22.5"`; running 0.23.6+1.g8046d57.

**Limitation to state plainly:** the plugin gives the Orchestrator a way to *pick* a
specialist. It gives no way for that specialist to *report back anywhere except its final
summary*, and no way for anyone to know a child started or finished except by the
Orchestrator's own turn.

### C. `send_message` capability — PASS (and it is deliberately not agent-callable)

- `gateway/outbound/send.py:28` carries an explicit design note:
  *"`send_message` is intentionally NOT registered as an agent-callable model tool (the
  agent must not fire cross-platform messages on its own)"*.
- `send_message` is in `agent/subagents/toolsets.py:19` `DELEGATE_BLOCKED_TOOLS` with the
  comment *"no cross-platform side effects"*.
- `hermes send` exists as a **CLI** (`hermes_cli/send_cmd.py`), and it accepts
  `--to PLATFORM[:channel[:thread]]`, i.e. thread targeting is supported.
- It cannot currently be used from this profile: `hermes send --to discord:...` from
  `HERMES_HOME=.../harmony-orchestrator` fails with
  *"Platform 'discord' is not configured … this shell is scoped to profile home
  …/harmony-orchestrator whose .env has no DISCORD_BOT_TOKEN"*, while noting the gateway
  (pid 3470728) running from `/home/flowpa/.hermes` does have discord connected.

Conclusion: a token-less profile cannot send. That is the intended boundary.

### D. Outbound routing restrictions — PASS, and this is the key control

`gateway/authz_mixin.py:252` `_shared_bot_target_allowed()`:

- Returns `True` for the primary profile, for a profile that owns its own bot on that
  platform, and for non-satellite profiles.
- For a **shared-bot satellite** (a profile served through the default profile's bot, which
  is what all 13 specialists are), the target must be one that an **enabled
  `profile_routes` entry maps to that profile** — otherwise it raises
  `SharedBotTargetRefused`: *"Profile 'X' shares the default profile's bot and no
  gateway.profile_routes entry routes discord:… to it; refusing to send through the shared
  bot."*
- `_is_shared_bot_satellite()` confirms a profile is a satellite when it owns no bot and a
  route targets it with `bot_profile: None`.

**This is the enforcement that makes requirement "only the related agent writes to its own
thread" true at the platform layer, not merely by convention.** A specialist cannot post to
another specialist's thread even if it somehow obtained send capability.

Note the asymmetry that matters for design: the **Orchestrator is not a satellite** — it is
served by the primary bot and its route is its own thread. Whether it may post to *other*
profiles' threads is a policy question, not a mechanical one. See §5.

### E. Discord thread IDs — PASS

`/home/flowpa/musicbot/agent/ROUTING_MAP.md` and
`agent/decisions/harmony_threads.json` agree, and the live `gateway.profile_routes` block
matches both. Guild `1430172762923733095`, parent channel `1578240221827309568`.

| Thread | Thread ID | Profile |
|---|---|---|
| 01-HARMONY-ORCHESTRATOR | 1578267107228123196 | harmony-orchestrator |
| 02-PRODUCT-MANAGER | 1578267183589625978 | harmony-product-manager |
| 03-SYSTEM-ARCHITECT | 1578267185812611192 | harmony-system-architect |
| 04-MUSIC-ENGINEER | 1578267188089847858 | harmony-music-engineer |
| 05-DISCORD-ENGINEER | 1578267190707228783 | harmony-discord-engineer |
| 06-MODERATION-ENGINEER | 1578267193492246630 | harmony-moderation-engineer |
| 07-DASHBOARD-ENGINEER | 1578267196029804675 | harmony-dashboard-engineer |
| 08-DATABASE-ENGINEER | 1578267198567350414 | harmony-database-engineer |
| 09-SECURITY-ENGINEER | 1578267201641648209 | harmony-security-engineer |
| 10-QA-ENGINEER | 1578267204007501954 | harmony-qa-engineer |
| 11-DEVOPS-ENGINEER | 1578267206234538045 | harmony-devops-engineer |
| 12-PERFORMANCE-ENGINEER | 1578267362912764075 | harmony-performance-engineer |
| 13-RESEARCH-ENGINEER | 1578267365378887741 | harmony-research-engineer |
| 14-DOCUMENTATION-ENGINEER | 1578267373432213514 | harmony-documentation-engineer |

### F. Thread notification capability — PASS, via Kanban, not via send_message

The mechanism already exists and is enabled:

- `gateway/kanban_watchers.py:60` `_kanban_notifier_watcher`, default interval 5 s.
- Gate: `kanban.notify_in_gateway`, **defaults `true`** (`kanban_cfg.get("notify_in_gateway", True)`).
- `gateway/kanban_watchers_notifier.py` delivers one message per terminal event, per
  subscription, then advances a cursor.
- `TERMINAL_KINDS` = `completed, blocked, gave_up, crashed, timed_out, status, archived,
  unblocked, block_loop_detected, review_requested, changes_requested`.
- **Dedup is the cursor, not unsubscribe**: the module docstring states *"The subscription is
  removed only when the task is `archived`: `done` is reversible, so the cursor — not
  unsubscribing — is the dedup mechanism"*. `claim_unseen_events_for_sub` advances the
  cursor atomically.
- **Profile ownership gate**: `_adapter_for_subscription()` refuses delivery when a
  `profile_routes` entry pins the chat to a different profile, and logs a warning telling
  the operator to re-subscribe with the correct `--notifier-profile`.
- Subscription shape is `(task_id, platform, chat_id, thread_id)` — thread-scoped by design.
- Delivery modes: `notify` (default, passive send), `notify+wake`, `wake`.

Current state in this profile: `kanban.review_dispatch: true`; board `default` exists and is
empty; `hermes kanban list` returns no tasks. **The machinery is wired but has never been
used here.**

### G. Child agent limitations — BLOCKED by design, and that is correct

A child agent, as measured from the source:

| Limitation | Evidence |
|---|---|
| Cannot call `send_message` | `DELEGATE_BLOCKED_TOOLS` includes it |
| Cannot call `delegate_task` (unless role=orchestrator) | same set, re-added only for orchestrator role |
| Cannot call `clarify` | same set |
| Cannot call `memory` | same set |
| Cannot call `cronjob_manage` | same set |
| Cannot call `kanban` toolsets | `_strip_blocked_tools` strips `{"delegation", "kanban"}` |
| Runs with `platform="subagent"` | `agent/subagents/spawn.py:319` |
| Has no `platform_toolsets.subagent` entry → falls back to `hermes-subagent`, which does not exist → no discord/discord_admin | `tools/toolsets.py:752` `_platform_default_toolset` |
| Holds no Discord token | no `DISCORD_BOT_TOKEN` in any specialist `.env`; only the default profile has it |
| Cannot ask the user anything | `clarify_callback=None` |
| Cannot persist across sessions | `skip_context_files=True`, `skip_memory` per checkpoint setting |

**The gap is not capability, it is observability.** Today, a specialist's work is visible
only as (a) its final summary returned to the Orchestrator, and (b) a live transcript file
under `cache/delegation/live/<delegation_id>/task-N.log`. Neither reaches Discord, and
nothing announces a start.

### H. Safe relay mechanisms — evaluated

| Mechanism | Works today? | Least privilege | Verdict |
|---|---|---|---|
| Give children `discord` toolset + bot token | Would need config surgery and a token copy into 13 profiles | **Fails** — 13 token copies, 13 write-capable identities, no per-thread enforcement for a non-satellite | **REJECT** |
| Child calls `hermes send` via terminal | Token absent in specialist homes, so it fails closed today | Would fail if a token were ever added | Reject as a design (depends on absence, not on policy) |
| Orchestrator calls `hermes send --to discord:<thread>` | **Blocked in this profile** — no token in the profile home; the gateway holds it | Good, but no start/progress events and no dedup ledger | Partial |
| Orchestrator posts via gateway adapter (its own turn) | Yes, mechanically | Good | Insufficient alone: a turn reply goes to the Orchestrator's own thread |
| **Kanban task + `notify-subscribe` per specialist thread** | **Yes, enabled by default** | **Best** — per-thread subscription, cursor dedup, profile gate, no new credentials | **RECOMMEND as transport** |
| `subagent_stop` hook → script → Discord | Hook exists with `child_status`, `child_summary`, `duration_ms` | Requires a token in a script's environment | Reject as primary: puts a credential in a hook |
| Direct Discord REST from a relay script | Needs a token | Would centralize the token in one place, but that one place is a script | Only if Kanban is rejected |

**Critical constraint discovered:** `hermes send` from the orchestrator profile **cannot**
reach Discord, because `DISCORD_BOT_TOKEN` lives in `/home/flowpa/.hermes/.env` (default
profile) and not in the orchestrator profile's `.env`. The gateway running from
`/home/flowpa/.hermes` holds the live connection. Any design that assumes the Orchestrator
can freely call `hermes send` is wrong on this host as configured.

That single fact reshapes the design: **the reliable publisher is the gateway's Kanban
notifier, which already has the adapter**, not a CLI call from a profile shell.

---

## 3. Requirements mapping

| # | Requirement | How the design satisfies it | Status |
|---|---|---|---|
| 1 | Orchestrator is control centre | It is the only component that creates tasks and subscribes threads. It already owns `delegate_task` and is the only role allowed to re-delegate. | Already true |
| 2 | Specialists receive tasks via delegation | `delegate_task` on `profile_routes`; verified live | Already true |
| 3 | Each specialist has its own Discord thread | 14 threads, 14 routes, IDs in §E | Already true |
| 4 | Assignment announced in the specialist thread | Kanban task created with `assignee=<specialist>` + `notify-subscribe` to that thread; the `claimed` event is a `TERMINAL_KIND`? **No** — see §5 gap | **Needs relay** |
| 5 | Progress and results published to the thread | `completed` / `blocked` / `review_requested` events are terminal kinds and are delivered | Partially true |
| 6 | Orchestrator collects all results | `delegate_task` returns summaries; `kanban_show` reads task state and events | Already true |
| 7 | Every activity carries a Task ID | Task ID is the Kanban `task_id` and the first field of every relayed message | **Needs convention** |

**The real gaps are two, not seven:** (4) there is no "claimed/started" delivery, and (7)
there is no enforced message format. Both are solved by the relay writer in §5.

---

## 4. Threat model

| Threat | Without mitigation | Mitigation in this design |
|---|---|---|
| A specialist posts to another specialist's thread | Possible if it ever gains send capability | `_shared_bot_target_allowed` refuses it at the adapter; specialists also have no token |
| A compromised child reads the bot token | Full account takeover | Children have no token and no `discord` toolset |
| Credentials leak into a message | Token/password in a public channel | Relay formatter is allowlist-based (§5.4); never echoes env, headers, or raw errors |
| Duplicate notifications | Channel spam, operator distrust | Kanban cursor dedup + relay idempotency key on `(task_id, event_kind, cursor)` |
| Notification storms | Rate-limit ban from Discord | One message per terminal event per task; coalescing rule in §5.5 |
| Orchestrator posts as itself into a specialist thread | Identity confusion | Allowed by design for announcements only, with a fixed `[ORCHESTRATOR]` prefix; specialists' own results are posted by the notifier under their own task |
| Prompt injection via a child summary | A child's text becomes instructions | Relay treats summaries as **data**: truncated, fenced, prefixed, never executed |
| Unbounded message size | Discord 2000-char limit, truncation confusion | Hard cap with explicit "truncated, full report at <path>" footer |

---

## 5. Design: HARMONY AGENT COMMUNICATION RELAY

### 5.1 Principle

**One publisher, many subscribers.** The Orchestrator creates the task; the gateway's
Kanban notifier delivers to the subscribed thread; specialists never hold a credential.

```
                 ┌──────────────────────────────┐
                 │  Orchestrator (control)      │
                 │  - owns delegate_task        │
                 │  - creates kanban task       │
                 │  - subscribes thread         │
                 └───────────┬──────────────────┘
                             │ delegate_task(profile=X, task_id=HARMONY-0NN)
                             ▼
                 ┌──────────────────────────────┐
                 │  Specialist child (no token) │
                 │  - works, writes report file │
                 │  - returns summary           │
                 └───────────┬──────────────────┘
                             │ task events (claimed/completed/blocked)
                             ▼
                 ┌──────────────────────────────┐
                 │  Kanban DB (SQLite, local)   │
                 └───────────┬──────────────────┘
                             │ claim_unseen_events_for_sub (cursor)
                             ▼
                 ┌──────────────────────────────┐
                 │  Gateway kanban notifier     │
                 │  - holds the bot adapter     │
                 │  - profile-ownership gate    │
                 │  - cursor dedup              │
                 └───────────┬──────────────────┘
                             │ one message per terminal event
                             ▼
                 Specialist's own Discord thread
```

### 5.2 Components

**C1. Task identity.** Every unit of work gets a Kanban task whose `task_id` is the
HARMONY Task ID (`HARMONY-0NN`). The Task ID is not a separate field that can drift — it
*is* the primary key. This satisfies requirement 7 structurally rather than by convention.

**C2. Assignment.** For each delegated unit:

```
hermes kanban create --board default \
  --title "HARMONY-041 — dashboard one-retry error contract" \
  --assignee harmony-dashboard-engineer \
  --body "<scope, file ownership, baseline commit, acceptance criteria>"
```

Then subscribe the specialist's thread:

```
hermes kanban notify-subscribe HARMONY-041 \
  --platform discord \
  --chat-id 1578267196029804675 \
  --chat-type thread \
  --notifier-profile harmony-dashboard-engineer \
  --parent-chat-id 1578240221827309568 \
  --guild-id 1430172762923733095
```

`--notifier-profile` must equal the profile the route pins, or
`_adapter_for_subscription` refuses delivery and logs the mismatch. That is the intended
behaviour and the reason this field is mandatory in the relay procedure.

**C3. Execution.** `delegate_task(profile=<specialist>, ...)`. The child works, writes its
report to `agent/reports/<TASK-ID>.md`, and returns a summary.

**C4. Publication.** The gateway notifier delivers terminal events to the subscribed thread.
No new code, no new credential.

**C5. Relay writer (the only new piece).** A small deterministic formatter that renders one
event into one Discord-safe message. It is *not* an agent and holds no credential. It runs
inside the notifier path as a message template, or as a pre-send filter.

### 5.3 Message format (mandatory, Task-ID first)

```
**[HARMONY-041]** ✅ completed
Agent: harmony-dashboard-engineer
Baseline: e4daeb0
Files: dashboard/lib/discord.ts, dashboard/app/api/auth/callback/route.ts
Tests: 3 passed
---
<summary, max 1200 chars, fenced if it contains code>
---
Full report: agent/reports/HARMONY-041.md
```

Rules:

- First token after `**` is always `[TASK-ID]`. No message without one.
- Status word from the fixed set `claimed | completed | blocked | failed | review`.
- `Agent:` is the profile that owns the task, never the publisher's identity.
- Files and Tests are optional; absent is written as `Files: —`, not omitted, so a reader
  can tell "none" from "truncated".
- Summary is capped at 1200 chars with an explicit truncation footer. Discord's limit is
  2000; the cap leaves room for the header and footer.
- No emoji beyond the fixed status glyph set, so filters can parse reliably.

### 5.4 Redaction (non-negotiable)

The formatter is **allowlist-based**, not blocklist-based. It renders only:

`task_id`, `status`, `agent`, `baseline_commit`, `files_modified` (paths only),
`tests_run`, `tests_passed`, `summary` (after filtering), `report_path`.

It never renders:

- environment variable values, or the key list
- headers, tokens, connection strings, DSNs
- raw `docker inspect` output
- stack traces verbatim (only the exception class and the first line, truncated)
- Discord snowflake IDs of users (guild/channel/thread IDs are fine, they are already public
  in the thread)
- anything matching `[A-Za-z0-9_\-]{32,}` outside a fenced block, as a coarse token guard

A pre-send scan rejects the message and raises an incident if it matches a
secret-shaped pattern. Fail closed: better a missing notification than a leaked token.

### 5.5 Anti-duplication

Three layers, because one is not enough:

1. **Cursor.** `claim_unseen_events_for_sub` advances atomically per subscription; the same
   event cannot be claimed twice. This is the primary mechanism and it is already shipped.
2. **Idempotency key.** The relay writer derives `sha256(task_id + event_kind + cursor)`
   and keeps a local set. A duplicate render is dropped before send. Guards against a
   re-delivery after a notifier restart.
3. **Coalescing rule.** If a task emits more than one non-terminal event within 60 s, only
   the last is rendered as a progress line; terminal events are never coalesced away.

Explicitly **not** doing: suppressing terminal events because a task was "already
announced". A completed task must always produce exactly one completion message, even if
its claim message was missed.

### 5.6 Ownership enforcement

| Actor | May write to | Enforced by |
|---|---|---|
| Specialist child | nothing | `DELEGATE_BLOCKED_TOOLS`, `platform="subagent"`, no token |
| Specialist profile (its own turn) | its own thread | `_shared_bot_target_allowed` route check |
| Gateway notifier | the subscribed thread only | `_adapter_for_subscription` profile gate + `(task, platform, chat, thread)` key |
| Orchestrator | its own thread; announcements to a specialist thread only via the C5 formatter with `[ORCHESTRATOR]` prefix | Convention + formatter. **Not** mechanically enforced — stated as a residual risk |

The last row is honest: the Orchestrator is the primary profile, so
`_shared_bot_target_allowed` returns `True` for it. If the operator wants mechanical
enforcement of "Orchestrator never posts in a specialist thread", that requires either a
second bot identity for the Orchestrator or a policy layer. Both are larger than this
design; §7 lists it as a residual risk rather than pretending it is solved.

### 5.7 Lifecycle (one task, end to end)

```
1. Orchestrator: hermes kanban create --assignee <specialist>   → HARMONY-0NN
2. Orchestrator: hermes kanban notify-subscribe ... --notifier-profile <specialist>
3. Orchestrator: promote the card; the gateway dispatcher claims it and spawns
   the assignee profile as the worker
4. Worker (the specialist profile): does the work, writes agent/reports/HARMONY-0NN.md,
   self-completes the card with kanban_complete (it holds the run id)
5. Gateway notifier: claims the completed event, renders via C5, posts to the thread
6. Orchestrator: reads the run result and event evidence, integrates, reports in its
   own thread
```

Completion ownership follows the run, not the role: the dispatcher-spawned worker owns
and closes its run; a claimless `kanban complete` on a live card is refused
(`LiveClaimError`). The orchestrator closes only cards that have no worker run (created
blocked, or read-only delegation outside the dispatcher). `--force` closes a live
worker's run and is an explicit operator override, never a routine step. Do not promote
a card and also `delegate_task` the same Task ID: that spawns two agents.

### 5.8 What "announced on assignment" actually requires

The brief asks for assignment to be announced in the specialist thread. Kanban's terminal
kinds do **not** include `claimed`. Two options:

**Option 1 (recommended, zero code).** The Orchestrator posts the assignment line itself
into the specialist thread when it creates the task. One message, `[ORCHESTRATOR]` prefix,
Task ID first. Requires either (a) a token in the orchestrator profile home, or (b) the
Orchestrator asking the default-profile gateway to send.

**Option 2 (small code).** Add a `claimed` delivery to the notifier's event set. `claimed`
already fires (`kanban_task_claimed` hook exists, fires in the DISPATCHER right before
spawn), so the event exists; only the delivery filter (`TERMINAL_KINDS`) excludes it.

**Decision (2026-12-04): Option 2 approved by the operator and implemented.** `claimed`
was added to `TERMINAL_KINDS`, with a dedicated passive formatter
(`gateway.kanban.ping.claimed`); it is not a wake kind, so it pings without waking an
agent. The change lives in Hermes core plus a locale overlay and is inactive until the
gateway is restarted in an approved maintenance window. Until then the specialist thread
receives the completion message only.

### 5.9 Failure modes

| Failure | Behaviour | Detection |
|---|---|---|
| Notifier down | Events accumulate; cursor not advanced; delivered on restart | `kanban.notify_in_gateway` check; no message for a completed task |
| Wrong `--notifier-profile` | Delivery refused with a warning naming the correct profile | Warning in gateway log |
| Thread archived/deleted | Adapter send fails; subscription retained | Send failure counter per subscription |
| Child crashes | `crashed` is a terminal kind → notification fires | Message with `failed` status |
| Task never completed | No notification. **Silent gap.** | Worker owns completion: a dispatcher-spawned worker that dies before completing leaves the card `running`; the reaper/reclaim path must surface it. Orchestrator polls card status, does not force-close live runs |
| Relay renders a secret | Pre-send scan rejects, incident raised | Fail-closed, no message |

The "task never completed" row is the most likely real-world failure; the design's answer
is the worker-owned completion in §5.7 plus the reaper, not a claimless orchestrator call.

---

## 6. Implementation plan (NOT executed)

| Step | Change | Owner | Risk |
|---|---|---|---|
| R-10 | Document the relay procedure in `agent/GLOBAL_CONTRACT.md` (task create → subscribe → delegate → complete) | documentation-engineer | none |
| R-11 | Add `agent/RELAY_TEMPLATE.md` — the exact message format from §5.3 | documentation-engineer | none |
| R-12 | Enable `kanban.notify_in_gateway` explicitly in the orchestrator config (it already defaults true; make it visible) | devops-engineer | none |
| R-13 | Decide Option 1 vs Option 2 for assignment announcement (§5.8) | **operator decision** | Option 1 needs a credential decision; Option 2 touches core |
| R-14 | If Option 2: widen `TERMINAL_KINDS` to include `claimed` | requires Hermes core change, separate approval | low, but outside repo |
| R-15 | Dry-run one task end to end (create → subscribe → delegate → complete → verify message in thread) | orchestrator | none, reversible |
| R-16 | Only if R-15 fails: consider the relay-writer script | orchestrator | adds a component |

Steps R-10 to R-12 and R-15 are configuration and documentation. **No source code changes
in the Harmony repo are required for the recommended design.**

---

## 7. Residual risks and limits

1. **Orchestrator can post anywhere in the guild.** It is the primary profile, so
   `_shared_bot_target_allowed` passes it. "Only the related agent writes to its thread" is
   mechanically enforced for specialists but **conventional** for the Orchestrator. A second
   bot identity would fix it; that is a credential and operational decision, not a code fix.
2. **No start notification without R-13/R-14.** Assignment announcement is the one
   requirement not fully met by existing machinery.
3. **Kanban board is currently empty.** The machinery is wired but unexercised here; R-15
   must prove it before any claim of PASS.
4. **`hermes send` is unusable from profile homes.** Any future design that assumes
   otherwise will fail. The token lives in the default profile only.
5. **Child summaries are self-reports.** The relay publishes what the child said, not what
   it proved. The Orchestrator must verify before marking a task done; the message format
   should not be read as certification.
6. **Notifier is poll-based (5 s).** Up to 5 s latency, and a burst of N tasks produces N
   messages in one tick. No batching in this design; acceptable at 13 specialists, would
   need coalescing at 100.
7. **Thread deletion breaks a subscription silently** until a send fails.
8. **No cross-guild support.** All routes pin one guild. A second guild would need new
   routes and new threads.
9. **`subagent_stop` hook exists** (`child_status`, `child_summary`, `duration_ms`) and could
   post directly, but it would need a credential in the hook's environment. Not recommended
   for that reason alone.

---

## 8. Verdict

| Question | Answer |
|---|---|
| Does `delegate_task` automatically post to Discord? | **No.** Verified: children have no `discord` toolset, no token, and `send_message` is blocked. |
| Do all 14 threads exist and route correctly? | **Yes.** 14 routes, 14 IDs, all matching. |
| Can a specialist write to another specialist's thread? | **No**, refused by `_shared_bot_target_allowed`. |
| Is there an existing notification mechanism? | **Yes** — Kanban notifier, enabled by default, cursor-deduped, profile-gated. |
| Is a new credential required? | **No** for the recommended design. |
| Is new source code required? | **No** for the Harmony repo. One possible Hermes-core tweak (R-14) for assignment announcements. |
| Is the design least-privilege? | **Yes** — children hold no credential and no send capability; the gateway is the single publisher. |
| What is not solved? | Assignment-start notification (needs R-13), and mechanical enforcement of the Orchestrator's own posting (needs a second bot identity). |

**Recommended: proceed with R-10, R-11, R-12, R-15. Defer R-13 to the operator. Do not
build a relay script unless R-15 proves the built-in path insufficient.**

---

## 9. Status

| Item | Status |
|---|---|
| Audit A–H | PASS (all eight answered with cited evidence) |
| Design | PASS (proposed, not implemented) |
| Source code changed | none |
| Container changed | none |
| Credential changed | none |
| New dependency proposed | none |
| Dry run performed | **NOT TESTED** — no task created, nothing subscribed, no message sent |
| Overall | **DESIGN ONLY — awaiting approval** |
