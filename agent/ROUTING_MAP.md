# Discord routing map

Guild: `1430172762923733095` (awweawe)
Parent channel: `1578240221827309568` (#musicbot)

One Discord bot identity. The primary gateway multiplexes; each thread
routes to one Hermes profile via `gateway.profile_routes`.

| Thread | Thread ID | Profile |
|---|---|---|
| 01-HARMONY-ORCHESTRATOR | `1578267107228123196` | `harmony-orchestrator` |
| 02-PRODUCT-MANAGER | `1578267183589625978` | `harmony-product-manager` |
| 03-SYSTEM-ARCHITECT | `1578267185812611192` | `harmony-system-architect` |
| 04-MUSIC-ENGINEER | `1578267188089847858` | `harmony-music-engineer` |
| 05-DISCORD-ENGINEER | `1578267190707228783` | `harmony-discord-engineer` |
| 06-MODERATION-ENGINEER | `1578267193492246630` | `harmony-moderation-engineer` |
| 07-DASHBOARD-ENGINEER | `1578267196029804675` | `harmony-dashboard-engineer` |
| 08-DATABASE-ENGINEER | `1578267198567350414` | `harmony-database-engineer` |
| 09-SECURITY-ENGINEER | `1578267201641648209` | `harmony-security-engineer` |
| 10-QA-ENGINEER | `1578267204007501954` | `harmony-qa-engineer` |
| 11-DEVOPS-ENGINEER | `1578267206234538045` | `harmony-devops-engineer` |
| 12-PERFORMANCE-ENGINEER | `1578267362912764075` | `harmony-performance-engineer` |
| 13-RESEARCH-ENGINEER | `1578267365378887741` | `harmony-research-engineer` |
| 14-DOCUMENTATION-ENGINEER | `1578267373432213514` | `harmony-documentation-engineer` |

Routes are thread-scoped (specificity 8 + guild 2), so they beat any
channel- or guild-level route already present.

Delegation inside Hermes does not travel through Discord: Orchestrator
calls specialists with `delegate_task` on the `profile_routes` backend.
Discord threads are for human <-> agent conversation only.
