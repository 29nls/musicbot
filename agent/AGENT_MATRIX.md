# Agent routing matrix

Pick the owning agent by the kind of question, not by file location.

| Work | Primary agent | Consult |
|---|---|---|
| Scope, priority, acceptance criteria | harmony-product-manager | harmony-orchestrator |
| Module boundaries, contracts, debt | harmony-system-architect | harmony-documentation-engineer |
| Playback, queue, Lavalink, voice | harmony-music-engineer | harmony-performance-engineer |
| Commands, interactions, Discord API | harmony-discord-engineer | harmony-qa-engineer |
| Moderation, automod, tickets, audit | harmony-moderation-engineer | harmony-security-engineer |
| Dashboard UI, OAuth, accessibility | harmony-dashboard-engineer | harmony-security-engineer |
| Schema, query, index, cache | harmony-database-engineer | harmony-performance-engineer |
| Authz, secrets, CVEs, privacy | harmony-security-engineer | harmony-orchestrator |
| Tests, build, typecheck, lint | harmony-qa-engineer | every agent |
| Docker, CI, infra, monitoring | harmony-devops-engineer | harmony-security-engineer |
| CPU, memory, latency, concurrency | harmony-performance-engineer | harmony-database-engineer |
| Upstream versions, advisories | harmony-research-engineer | harmony-security-engineer |
| Docs, changelog, setup | harmony-documentation-engineer | harmony-product-manager |

Cross-cutting rule: any CRITICAL security finding stops other work until
Orchestrator has it in a report.

## Runtime facts every agent needs

The stack runs on Docker Compose (`harmony_default` bridge, 172.18.0.0/16).
Verified state at `e4daeb0`: redis, lavalink, postgres, bot, dashboard all
running and healthy; `harmony-migrate` exited 0 by design. Details and evidence:
`reports/PRE_DEVELOPMENT_AUDIT.md`.

- Redis and Lavalink are **internal only**, not published to the host. A closed
  host port does not mean the service is down. Never classify service state from
  host port inspection; use container state, Docker health, in-container
  reachability, or application evidence.
- Container-mutating actions (restart, stop, recreate, remove, prune, volume
  delete) are operator actions. Agents read; agents do not mutate the stack.
- Docker inspection needs operator-supplied root for that session. Do not add
  users to the `docker` group or install unrestricted `sudo` without explicit
  operator approval.
