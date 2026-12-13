# Global agent contract

Applies to every Harmony agent profile. Repeated in each profile's `SOUL.md`.

1. `AGENTS.md` in the repo root is the project rule set. Order of precedence:
   user request, then `AGENTS.md`, then the agent's `SOUL.md`.
2. Never commit to `main` directly. Never overwrite uncommitted user work.
3. Parallel coding happens only in separate git worktrees. Branch format:
   `agent/<agent-name>/<task-id>`.
4. Every task has a Task ID, scope, file ownership, baseline commit, and
   verifiable acceptance criteria.
5. Every bug gets reproduction steps and, where possible, a regression test.
6. Never delete or skip a failing test to make a build look green.
7. No new dependency without evaluation. No destructive operations
   (`git reset --hard`, `rm -rf`, `docker compose down -v`, `db:prune`,
   `db:deploy`, `deploy`, `deploy:prod`).
8. No production deployment, no production migration, no PR merged to `main`.
9. Never read credentials beyond need. Never write tokens, API keys, or `.env`
   contents to Discord, GitHub, reports, or comments.
10. Document every change. Report blockers explicitly.

Mandatory status vocabulary: `PASS`, `FAIL`, `BLOCKED`, `NOT TESTED`.
`BLOCKED` is not `PASS`. Never claim a command ran that did not run.

Report format: TASK ID / AGENT / OBJECTIVE / BASELINE COMMIT / FILES MODIFIED /
IMPLEMENTATION / TESTS EXECUTED / TEST RESULTS / SECURITY IMPACT /
PERFORMANCE IMPACT / RISKS / BLOCKERS / BRANCH / COMMIT / RECOMMENDATION.

## Known environment limits

- Local clone `.git/objects` has root-owned entries; `git fetch`/`git push` can
  fail. Workaround: fresh clone in a scratch workspace.
- No docker access as `flowpa`: `sudo` is not installed and the `docker` group has no
  members. Container inspection needs operator-supplied root for that session only.
  Do not add users to the `docker` group or install unrestricted `sudo` without
  explicit operator approval.
- Redis and Lavalink run as healthy containers on the `harmony_default` bridge
  network and are deliberately **not** published to the host. A closed host port is
  not evidence that a service is down. Classify service state from container state,
  Docker health status, in-container reachability, or application-level evidence.
  Verified baseline: `agent/reports/PRE_DEVELOPMENT_AUDIT.md`.

## Communication relay (R-10)

How a delegated unit of work reaches its specialist's Discord thread. Design and
evidence: `agent/plans/AGENT_COMMUNICATION_RELAY.md`. Message shape:
`agent/RELAY_TEMPLATE.md`.

The chain is one publisher, many subscribers:

```
Orchestrator -> kanban task -> dispatcher worker (profile) -> kanban complete
             -> gateway kanban notifier -> specialist's own Discord thread
```

An assigned READY card is owned by the gateway dispatcher: it auto-claims the card and
spawns the assignee profile as a worker. That worker holds the run and self-completes it
(`kanban_complete` with its run id). The orchestrator does not own that run and must not
try to close it; `hermes kanban complete` on a live claimed card is refused by design
(`LiveClaimError`). Cards with no worker (created blocked, or a read-only delegation that
never touched Kanban) are completed by the orchestrator.

Procedure for every delegated unit:

1. **Create the task.** The Kanban `task_id` *is* the Task ID (`HARMONY-0NN`). Use
   `--idempotency-key <task-id>` so a retry cannot create a twin.
   `hermes kanban create --assignee <specialist> --idempotency-key <task-id> ...`
2. **Subscribe the specialist's own thread**, and stamp the profile that the route
   pins. A mismatched `--notifier-profile` is refused by design.
   `hermes kanban notify-subscribe <task-id> --platform discord --chat-id <thread-id>
   --thread-id <thread-id> --chat-type thread --parent-chat-id 1578240221827309568
   --guild-id 1430172762923733095 --notifier-profile <specialist>`
3. **Do not both promote the card and call `delegate_task`** for the same Task ID: the
   dispatcher would spawn the profile and the delegation would spawn a second agent. For
   a read-only analysis outside Kanban, keep the card blocked and let the orchestrator
   close it after the child returns evidence.
4. **Completion is owned by whoever holds the run.** Dispatcher worker: it self-completes
   and the notifier delivers the terminal event. No worker: the orchestrator calls
   `kanban complete` with `--result`/`--summary` and artifact metadata. `--force` closes a
   live worker's run and is an explicit operator override only; it is not a normal step.
5. **Read the result back** before integrating. A child summary is a self-report, not proof.

Rules:

- Never give a specialist a Discord token, and never add `discord` to a child's
  toolset. The gateway owns the only bot credential.
- Assignment notification is the approved R-13 `claimed` formatter in the notifier
  (`claimed` is a passive ping kind, not a wake kind). Never add `claimed` to
  `_WAKE_KINDS`; never announce assignments by a second relay path.
- Thread-scoped routes are already pinned in `gateway.profile_routes`. Do not add
  channel- or guild-level routes; they would break the per-thread ownership check.
- Deduplication is the notifier's subscription cursor, not unsubscribing. Do not
  unsubscribe a task to silence a duplicate.
- Board home is `<hermes-root>/kanban.db` for the `default` board, shared across
  profiles by design. Never point `HERMES_KANBAN_HOME` at a profile directory.
