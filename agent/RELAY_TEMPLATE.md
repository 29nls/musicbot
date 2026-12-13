# Relay message template (R-11)

Shape of every message the Kanban notifier posts to a specialist thread.
Design and evidence: `agent/plans/AGENT_COMMUNICATION_RELAY.md` §5.3-§5.4.
Contract: `agent/GLOBAL_CONTRACT.md` (Communication relay).

## Format

```
**[<TASK-ID>]** <status glyph> <status>
Agent: <specialist profile>
Baseline: <baseline commit, or "->>
Files: <paths, or "->>
Tests: <run count> run, <passed> passed, or "->>
---
<summary, max 1200 chars, fenced if it contains code>
---
Full report: <report path, or "->>
```

## Rules

- The first token after `**` is always `[TASK-ID]`. No Task ID, no message.
- Status is one of `claimed | completed | blocked | failed | review`.
- `Agent:` is the profile that owns the task, never the publisher.
- Absent fields are written as `->>`, never omitted, so a reader can tell "none"
  from "truncated".
- Summary cap 1200 chars with an explicit truncation footer. Discord's limit is
  2000; the cap leaves room for header and footer.
- Status glyphs are fixed: `completed` check, `blocked` warning, `failed` cross,
  `review` eyes, `claimed` rocket. Nothing else, so filters can parse.
- Orchestrator announcements into a specialist thread carry an `[ORCHESTRATOR]`
  prefix instead of a status. That is convention, not enforcement (see plan §5.6
  residual risk 1).

## Redaction (fail closed)

The renderer is allowlist-based. It emits only: `task_id`, `status`, `agent`,
`baseline_commit`, `files_modified` (paths only), `tests_run`, `tests_passed`,
`summary` (filtered), `report_path`.

It never emits: env values or key lists, headers, tokens, DSNs, raw `docker
inspect` output, verbatim stack traces (class + first line only), user snowflakes.
A pre-send scan rejects any message matching a secret-shaped pattern outside a
fenced block. A missing notification is preferable to a leaked credential.

## Dedup

Three layers, in order: the subscription cursor (`claim_unseen_events_for_sub`,
atomic, primary), an idempotency key `sha256(task_id + event_kind + cursor)`,
and 60 s coalescing of non-terminal progress events. Terminal events are never
coalesced away. Do not unsubscribe a task to silence a duplicate.
