# Harmony agent operations

Operational home for the Harmony autonomous multi-agent system.

- `AGENT_REGISTRY.md` — who exists, what each agent owns.
- `AGENT_MATRIX.md` — which agent to call for which kind of work.
- `TASK_BOARD.md` — single source of truth for task status.
- `TASK_TEMPLATE.md` — copy this for every new task.
- `GLOBAL_CONTRACT.md` — rules every agent obeys (mirrored in each SOUL.md).
- `ROUTING_MAP.md` — Discord thread IDs mapped to Hermes profiles.

Subdirectories: `reports/` (agent output), `audits/` (security, dependency,
coverage), `plans/` (multi-step plans), `decisions/` (architecture decision
records), `logs/` (command transcripts worth keeping).

Rules of the house: `AGENTS.md` in the repo root wins over any agent persona.
Nothing here authorises a production deploy, a production migration, or a push
to `main`.
