# Agent registry

| Profile | Role | Ownership |
|---|---|---|
| `harmony-orchestrator` | Orchestrator | Routing, prioritisation, integration, QA oversight |
| `harmony-product-manager` | Product Manager | PRD, roadmap, acceptance criteria, feature gaps |
| `harmony-system-architect` | System Architect | Architecture, contracts, dependency graph, debt |
| `harmony-music-engineer` | Music Engineer | Lavalink, Shoukaku, queue, playback reliability |
| `harmony-discord-engineer` | Discord Engineer | discord.js commands, interactions, permissions |
| `harmony-moderation-engineer` | Moderation Engineer | Moderation, automod, tickets, audit trail |
| `harmony-dashboard-engineer` | Dashboard Engineer | Next.js dashboard, OAuth, accessibility |
| `harmony-database-engineer` | Database Engineer | Postgres, Prisma, Redis, schema, queries |
| `harmony-security-engineer` | Security Engineer | AppSec, authz, secrets, CVEs, privacy |
| `harmony-qa-engineer` | QA Engineer | Tests, regressions, typecheck, lint, build gates |
| `harmony-devops-engineer` | DevOps Engineer | Docker, CI/CD, infra, healthchecks, recovery |
| `harmony-performance-engineer` | Performance Engineer | CPU, memory, latency, concurrency, scaling |
| `harmony-research-engineer` | Research Engineer | Upstream releases, docs, advisories, evidence |
| `harmony-documentation-engineer` | Documentation Engineer | README, AGENTS.md, docs, changelog |

All profiles share the workspace `/home/flowpa/musicbot` as read reference.
Coding work runs in per-task worktrees, never in the shared tree.
