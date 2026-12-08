# HARMONY-PRODUCT-SCAN — product-impacting ecosystem developments

TASK ID: t_edb8ff02
AGENT: harmony-product-manager
DATE: 2026-12-06
TYPE: read-only product scan (only this report file written)
VERDICT: PASS

## Scope and evidence rules

- Stack baseline taken from the task as given, **not re-measured**: discord.js 14.27.0, shoukaku 4.3.0, Prisma 7.10.0, ioredis 6.0.0, zod 4.6.5, Node 24, Next 15.5.27, React 19.3.0, Postgres 16, Redis 7. Lavalink server version was **not** supplied.
- Docs inspected read-only: `PRD.md` and `PRD-DASHBOARD.md` heading structure (section numbers cited below); `AGENTS.md` read in full. No source file was opened.
- Labels: **[doc-verified]** = read in local docs this run; **[given]** = supplied by the task; **[external]** = public source linked; **[assumed]** = plausible but not checked in code; **[speculation]** = no evidence beyond inference.
- No recommendation here is a dependency bump. Each states keep / watch / adopt and a testable acceptance criterion.

## Ranked recommendations (highest value / lowest effort first)

### 1. ADOPT — Confirm the Lavalink server is >= 4.2.0 and that DAVE voice actually connects

- **Value/effort: highest / trivial.** Music playback is the product's core (`PRD.md` §5.1 MVP, §6.1 command list, §6.3 error behaviour). Since **2026-03-01 Discord admits only DAVE-capable voice clients** (stage channels excepted) and **Lavalink 4.2.0 is the first release with DAVE**, an older Lavalink node can accept a connection but never open the voice stream; the failure mode is silence, not a clear error.
- **Compatibility:** Shoukaku **4.3.0 (2026-02-28) is the first release with the required `channelId` voice-state field** — our baseline already meets the client requirement **[given]**. Older clients get a `400` with `token, endpoint, sessionId and channelId must be provided in voice state`. The server-side version is unknown **[assumed]**.
- **Acceptance criteria (QA):** (a) recorded Lavalink `/version` response is `>=4.2.0`; (b) with Redis/Lavalink available, `/play <url>` in a guild voice channel produces a `TrackStartEvent` and audible output on a real client; (c) regression fixture asserts the outgoing voice state contains `channelId`; (d) a Lavalink `400` mentioning missing `channelId` is surfaced as an operator-visible error, not silent failure. Local E2E is **BLOCKED** (Redis 6379 and Lavalink 2333 down in this environment) — record the check for the environment that has them.
- Evidence: [Lavalink v4 changelog](https://lavalink.dev/changelog/v4) · [Lavalink 4.2.0 discussion](https://github.com/lavalink-devs/Lavalink/discussions/1192) · [DAVE PR #1190](https://github.com/lavalink-devs/Lavalink/pull/1190) · [client minimum-version table, secondary](https://playnhost.com/knowledgebase/lavalink/How-to-connect-your-Discord-bot-to-Lavalink/).

### 2. ADOPT — Make channel handling resilient to Discord channel obfuscation

- **Value/effort: high / low-medium.** Since **2026-11-16 obfuscation is live for all bots**: over HTTP, `GET /guilds/{id}/channels` omits channels the bot cannot view; over Gateway, such channels arrive with `name = "___hidden___"`, flags bit `1 << 17` (`CHANNEL_OBFUSCATED`) and a single deny overwrite. Any feature that enumerates channels, caches names, computes permissions from every channel, or logs channel structure can now produce wrong data. Relevant to admin/logging (`PRD.md` §7.1, §7.2, §7.3), welcome/autorole (§7.4) and any dashboard channel picker or config parity (`PRD-DASHBOARD.md` §2.3, §4.6).
- **Compatibility:** no framework change needed; detection is a flag check **[external]**. Risk is local logic that treats the obfuscated name as real **[assumed]** — not verified in code this run.
- **Acceptance criteria (QA):** (a) a fixture Gateway channel with `CHANNEL_OBFUSCATED` set never writes `___hidden___` into logs, dashboard option lists or DB; (b) channel lookup by name skips obfuscated channels and returns a deterministic "no visible channel" result; (c) a `CHANNEL_UPDATE` that removes the flag refreshes the cached channel with full data; (d) no code path relies on `permission_overwrites` of an obfuscated channel for an authorization decision.
- Evidence: [Discord change log, 2026-08-12 and 2026-11-16 entries](https://docs.discord.com/developers/change-log).

### 3. ADOPT — Surface now-playing as voice channel status

- **Value/effort: high for users / low.** `PUT /channels/{id}/voice-status` accepts up to 500 characters; the **2026-10-29 clarification** lets a bot already connected to the channel set status with `SET_VOICE_CHANNEL_STATUS` even when `CONNECT` is denied (users not connected still need `MANAGE_CHANNELS`). This gives listeners the current track in place, directly supporting `PRD.md` §6.2 behaviour rules and §6.3 error feedback without new UI.
- **Compatibility:** discord.js 14.27.0 baseline likely requires a raw REST call or a small types extension rather than a helper **[assumed]**; `discord-api-types` added voice channel status in 0.38.49 (2026-06-17). No new dependency needed if `client.rest.put` is used.
- **Acceptance criteria (QA):** (a) on `TrackStartEvent` the connected voice channel status equals the bounded track label (<=500 chars, newlines stripped); (b) on track end / disconnect the status is cleared; (c) a `403` from the endpoint is logged at warn and never rejects the play flow; (d) a bot with `SET_VOICE_CHANNEL_STATUS` but without `CONNECT` in that channel still succeeds while connected; (e) status writes are rate-limited/coalesced (no write per position tick).
- Evidence: [Discord change log, 2026-04-20 and 2026-10-29 entries](https://docs.discord.com/developers/change-log) · [discord-api-types CHANGELOG](https://github.com/discordjs/discord-api-types/blob/main/CHANGELOG.md).

### 4. ADOPT — Define a minimal operator-facing product telemetry set before adding tools

- **Value/effort: high for operators / low.** `PRD-DASHBOARD.md` §4.5 already specifies Observability and §5.3 tracks implementation status; `PRD.md` §11 (Non-Functional Requirements) and §13 (KPI) define what success means. The ecosystem signal is a discord.js fix in **14.28.1 (2026-11-03): resolved channel permissions are now scoped to the interaction** — a reminder that permission/command errors are version-sensitive. Value comes from measuring product outcomes, not from another dashboard.
- **Compatibility:** no dependency decision here; instrument existing health endpoints and existing dashboard log sinks first **[assumed]**. Any OpenTelemetry addition must be evaluated separately per AGENTS.md §2 (no new dependency without need) and the dashboard's separate lockfile.
- **Acceptance criteria (QA):** (a) named counters exist for command failures by reason, voice-connect failures by reason, gateway reconnect count and dashboard auth failures; (b) each counter has a documented owner and an alert threshold in `PRD-DASHBOARD.md` §4.5 terms — **documentation change only after explicit task assignment**; (c) a test asserts a simulated `4014`/`400` voice error increments the right counter; (d) no token, API key or `.env` content appears in any emitted field.
- Evidence: [Discord change log](https://docs.discord.com/developers/change-log) · [discord.js 14.28.1 note, secondary](https://space-node.net/blog/discord-api-changes-whats-new-2026) · [Next.js OpenTelemetry guide (indexed here)](https://nextjs.org/docs/llms.txt).

### 5. ADOPT (process only) — Track the new Privileged Intent review rules

- **Value/effort: medium / trivial.** Since **2026-06-10** the review threshold is **10,000 unique users reachable, not 100 servers**; approval needs **annual reapplication**; App Verification and Privileged Intent review are now separate processes. Apps under 10,000 users keep self-service toggles. Our scale is assumed below the threshold **[assumed]** — this is an owner checklist item, not a code change. Touches `PRD.md` §12 Legal/privacy/compliance and §15 Risks.
- **Compatibility:** none. Do not request `MESSAGE_CONTENT` if slash commands/components cover the flow; a requested-but-disabled intent closes the Gateway with `4014` **[external]**.
- **Acceptance criteria (QA):** (a) owner can state the current reachable-user count and the next reapplication date; (b) README/SETUP intent list matches the intents actually requested in code (cross-check with `perms:scan`); (c) removing any unused privileged intent leaves all `PRD.md` §5.1 commands working in a staging guild.
- Evidence: [Discord change log, 2026-06-10 entry](https://docs.discord.com/developers/change-log) · [secondary explainer](https://space-node.net/blog/discord-api-changes-whats-new-2026).

### 6. WATCH — New member/role permission endpoints and implicit masking

- **Value/effort: medium / medium.** Four new endpoints (guild/channel, member/role) landed **2026-10-30**, with implicit permission masking on by default and `implicit=false` to opt out. They could replace local bitfield math for moderation and dashboard permission previews (`PRD.md` §7.1/§7.2, `PRD-DASHBOARD.md` §4.4 Security & Privacy).
- **Compatibility:** adds HTTP calls, latency and a new failure mode; only worthwhile where local computation is demonstrably wrong. No evidence of such a bug this run **[assumed]**.
- **Acceptance criteria (QA) if adopted:** (a) parity test: for a fixture matrix of role overwrites, endpoint result equals current local computation except documented implicit-mask cases; (b) permission preview degrades to "unknown" on endpoint error and never grants access by default; (c) added request volume measured against the dashboard's request budget.
- Evidence: [Discord change log, 2026-10-30 entry](https://docs.discord.com/developers/change-log).

### 7. WATCH — Next.js 16.x (Cache Components, `updateTag`/`refresh`, Request Insights, build analysis)

- **Value/effort: medium / high.** 16.0 introduced opt-in Cache Components and DevTools MCP; 16.4 recommends Cache Components for all apps and adds `ensureStatic`, `navigation()` and `prefetch()` (default in 17); 16.5 adds `next build --analyze`, Request Insights (dev only, last 500 requests), cross-deployment remote-cache reuse and faster Turbopack builds. Dashboard baseline is **15.5.27 [given]** — this is a major upgrade, not hygiene. Relevant to `PRD-DASHBOARD.md` §4.1/§4.2 architecture decisions, §4.5 Observability and §5.3 status.
- **Compatibility:** `revalidateTag` semantics changed and `updateTag`/`refresh` are Server-Actions-only; middleware becomes `proxy.ts`; can break session/OAuth flows. **Do not upgrade inside this task.** Prefer the cheap win: measure slow dashboard routes with existing tooling before deciding.
- **Acceptance criteria (QA) if adopted:** (a) `Dashboard / verify` and `Dashboard / compose` green on the upgrade branch; (b) all auth/OAuth and config-save flows (`PRD-DASHBOARD.md` §2.2/§2.3) pass Playwright or equivalent; (c) a recorded trace shows no stale config served after a save (read-your-writes); (d) bundle report attached and no dependency added without an explicit evaluation note.
- Evidence: [Next.js 16](https://nextjs.org/blog/next-16) · [16.4](https://nextjs.org/blog/next-16-4) · [16.5](https://nextjs.org/blog/next-16-5) · [independent 16.4 summary](https://www.infoq.com/news/2026/11/nextjs-16-4-cache-components/).

### 8. KEEP OUT OF SCOPE — Activities, audio link previews, age assurance, Social SDK changes

- **Value/effort: low / very high.** Activities GA, monetization SDK, `LAUNCH_ACTIVITY` callbacks, user-installed apps, audio-file embed previews (2026-11-23), age assurance (2026-09-22) and Social SDK releases target game/social apps, not a music+admin bot with a private operator dashboard. No matching story in `PRD.md` §3.2 Non-Goals / §5.3 Phase 3 or `PRD-DASHBOARD.md` §2.5 Non-goals v1. Adopting would be scope creep prohibited by AGENTS.md §2.
- **Compatibility:** no action; age-assurance effects are runtime observations, not implementation work **[external]**. Only re-evaluate if `PRD.md` §5.3 is explicitly amended to include an Activity.
- **Acceptance criteria (QA):** none — tracked as a deliberate non-decision. Reopen only when a PRD section cites an Activity or Social SDK use case.
- Evidence: [Discord change log (Activities GA 2024-09-26, audio previews 2026-11-23, age assurance 2026-09-22, Social SDK 1.11.24259)](https://docs.discord.com/developers/change-log).

## Summary table

| # | Development | Call | Value | Effort | Main reference |
|---|---|---|---|---|---|
| 1 | Lavalink DAVE / Shoukaku 4.3.0 voice path | ADOPT | highest | trivial | Lavalink v4 changelog |
| 2 | Channel obfuscation live for all bots | ADOPT | high | low-med | Discord change log 11-16 |
| 3 | Voice channel status for now-playing | ADOPT | high | low | Discord change log 10-29 |
| 4 | Minimal product telemetry set | ADOPT | high | low | discord.js 14.28.1 note, PRD-DASH §4.5 |
| 5 | Privileged intent review rule change | ADOPT (process) | medium | trivial | Discord change log 06-10 |
| 6 | New permission endpoints | WATCH | medium | medium | Discord change log 10-30 |
| 7 | Next.js 16.x | WATCH | medium | high | Next.js 16 / 16.4 / 16.5 |
| 8 | Activities, Social SDK, audio previews, age assurance | KEEP OUT | low | very high | Discord change log |

## Report block

TASK ID: t_edb8ff02
AGENT: harmony-product-manager
OBJECTIVE: rank product-impacting ecosystem developments for Harmony with evidence, compatibility risk and testable acceptance criteria; no PRD/roadmap edits.
BASELINE COMMIT: not measured (task instructed baseline reuse; no git command run).
FILES MODIFIED: `agent/reports/HARMONY-PRODUCT-SCAN.md` only (new file). No roadmap or PRD change.
IMPLEMENTATION: read `AGENTS.md` in full; enumerated heading structure of `PRD.md` and `PRD-DASHBOARD.md`; reviewed Discord developer change log, Lavalink v4 changelog/releases, discord-api-types changelog and Next.js 16/16.4/16.5 release notes; produced 8 ranked keep/watch/adopt recommendations with QA-testable criteria.
TESTS EXECUTED: none. Read-only research task; no build, lint, typecheck or bot test invoked.
TEST RESULTS: NOT TESTED (no code changed). Document scan PASS: both PRDs present and section numbers cited as verified. All stack compatibility statements marked given/assumed/external explicitly.
SECURITY IMPACT: none this run. Recommendation #4 explicitly forbids credentials in telemetry; #2 and #6 require fail-closed permission behaviour.
PERFORMANCE IMPACT: none this run. #3 adds coalesced status writes; #6 and #7 note added request/render cost and require measurement before adoption.
RISKS: environment cannot validate voice playback (Redis 6379 and Lavalink 2333 down); Lavalink server version unknown; no source inspection was performed, so all code-state claims are assumptions to be confirmed by the implementing agent.
BLOCKERS: none for this deliverable. Voice E2E verification is environment-blocked and recorded as such, not claimed PASS.
BRANCH: none (read-only task, scratch workspace).
COMMIT: none.
RECOMMENDATION: adopt #1–#5 in separate scoped tasks with the acceptance criteria above; watch #6–#7; explicitly decline #8. Do not change PRD.md or AUTONOMOUS_DEVELOPMENT_ROADMAP.md on the basis of this scan without an owner decision.
