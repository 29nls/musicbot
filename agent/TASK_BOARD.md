# Harmony task board

Single source of truth for work status. Statuses: BACKLOG, READY, IN_PROGRESS,
BLOCKED, REVIEW, QA, DONE, REJECTED.

| TASK ID | ASSIGNED | OBJECTIVE | STATUS | BRANCH | DELIVERABLE |
|---|---|---|---|---|---|
| HARMONY-000 | harmony-orchestrator | Multi-agent system bootstrap and verification | REVIEW | n/a | agent/reports/HARMONY_AGENT_SETUP_REPORT.md |
| HARMONY-001 | harmony-orchestrator | Verify live Discord thread routing after gateway restart | BLOCKED | n/a | post_restart_check.txt |
| HARMONY-002 | harmony-orchestrator | Pre-development baseline audit of the running Docker stack | DONE | n/a | agent/reports/PRE_DEVELOPMENT_AUDIT.md |
| HARMONY-003 | harmony-orchestrator | Autonomous development roadmap | DONE | n/a | agent/plans/AUTONOMOUS_DEVELOPMENT_ROADMAP.md |
| HARMONY-010 | harmony-devops-engineer | Clear host disk pressure (89% used) | READY | n/a | agent/reports/HARMONY-010.md |
| HARMONY-011 | harmony-database-engineer | Fix 964 `user "test"` Postgres auth failures / test DB | READY | n/a | agent/reports/HARMONY-011.md |
| HARMONY-012 | harmony-devops-engineer | Diagnose dashboard `discord.com` EAI_AGAIN | IN_PROGRESS | n/a | agent/reports/HARMONY-012.md |
| HARMONY-013 | harmony-security-engineer | Propose scoped read-only Docker path for agents | READY | n/a | agent/reports/HARMONY-013.md |
| HARMONY-020 | harmony-qa-engineer | Baseline typecheck/lint/test/build on `e4daeb0` | IN_PROGRESS | n/a | agent/reports/HARMONY-020.md |
| HARMONY-004 | harmony-orchestrator | Finding triage F-01..F-06 (read-only root cause) | DONE | n/a | agent/reports/FINDING_TRIAGE_REPORT.md |
| HARMONY-005 | harmony-orchestrator | Finding remediation plan | DONE | n/a | agent/plans/FINDING_REMEDIATION_PLAN.md |
| HARMONY-006 | operator | F-06 CRITICAL: rotate root password, purge state.db rows 319/394 | BLOCKED | n/a | agent/reports/HARMONY-006_OPERATOR_RUNBOOK.md + rotation timestamp |
| HARMONY-041 | harmony-dashboard-engineer | R-01 dashboard one-retry error contract (F-02b) | READY | agent/harmony-dashboard-engineer/HARMONY-041 | agent/reports/HARMONY-041.md |
| HARMONY-042 | harmony-database-engineer | R-02 harmony_test DB + loud-failure guard (F-01) | READY | agent/harmony-database-engineer/HARMONY-042 | agent/reports/HARMONY-042.md |
| HARMONY-043 | harmony-devops-engineer | R-03 safe disk reclaim ~4.7G (F-03) | READY | n/a | agent/reports/HARMONY-043.md |
| HARMONY-044 | harmony-devops-engineer | R-04 two DNS upstreams via compose `dns:` (F-02a) | DONE | fix/ci-lint-config | `docker-compose.yml` + `3eab5cc` |
| HARMONY-045 | harmony-devops-engineer | R-05 log rotation + retention | READY | n/a | agent/reports/HARMONY-045.md |
| HARMONY-046 | harmony-documentation-engineer | R-06 withdraw F-04 from audit report | READY | n/a | agent/reports/HARMONY-046.md |
| HARMONY-047 | harmony-security-engineer | R-07 docker-socket-proxy design + staged deploy | BLOCKED | n/a | agent/reports/HARMONY-047.md |
| HARMONY-AUDIT-MUSIC-001 | harmony-orchestrator | Voice close 4006, lease race, 10062 cascade, DNS retry | DONE (deployed 2026-12-09) | fix/ci-lint-config | agent/reports/HARMONY-AUDIT-MUSIC-001.md |

## How to update

1. Copy `TASK_TEMPLATE.md` into `reports/<TASK-ID>.md`.
2. Move the row status as work progresses; never skip `QA`.
3. A task is `DONE` only with a reviewer verdict and evidence in the row.
