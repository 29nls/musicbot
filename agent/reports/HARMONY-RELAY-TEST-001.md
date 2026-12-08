# HARMONY-RELAY-TEST-001 — Roadmap vs PRD consistency audit

| Field | Value |
| --- | --- |
| TASK ID | HARMONY-RELAY-TEST-001 |
| AGENT | harmony-product-manager |
| OBJECTIVE | Audit consistency of the Musicbot roadmap against the PRD |
| BASELINE COMMIT | `e4daeb0` (`fix/ci-lint-config`) — confirmed on disk |
| FILES MODIFIED | `agent/reports/HARMONY-RELAY-TEST-001.md` (this file only) |
| Verdict | **FAIL** — 13 roadmap/PRD disagreements, 5 non-PRD document conflicts, 17 of 19 roadmap tasks uncovered or only partially covered |

Status vocabulary: PASS / FAIL / BLOCKED / NOT TESTED. BLOCKED is never PASS.

Documents compared:

- `agent/plans/AUTONOMOUS_DEVELOPMENT_ROADMAP.md` (141 lines) — the roadmap
- `PRD.md` (582 lines) — product requirements
- `PRD-DASHBOARD.md` (782 lines) — dashboard requirements
- `agent/reports/PRE_DEVELOPMENT_AUDIT.md` — the roadmap's declared input
- `agent/reports/FINDING_TRIAGE_REPORT.md` — newer, corrects parts of the audit
- Repository cross-checks: `prisma/schema.prisma`, `lavalink/application.yml`,
  `docker-compose.yml`, `dashboard/`, `package.json`, `agent/TASK_BOARD.md`

---

## 1. Method

Read-only audit. No source code, no container, no credential touched. Every
disagreement cites both sides with file and line. Where a claim rests on the
repository rather than a document, the command that produced it is named.

**A prior partial version of this report existed at this path** and was read in
full before being merged. Its findings were independently re-verified against
the cited lines and are retained below with attribution to their evidence, not
to their authorship. Findings it missed and findings it got wrong are called out
where relevant (see §4.1 on HARMONY-062).

One scope fact shapes everything after it: **the roadmap contains zero
references to either PRD.** `grep -c -i prd` over
`AUTONOMOUS_DEVELOPMENT_ROADMAP.md` returns `0`; the same file contains no
occurrence of a PRD milestone identifier (`M0`–`M6`) or a dashboard phase
identifier (`F0`–`F4`) [V]. The roadmap's only declared input is
`PRE_DEVELOPMENT_AUDIT.md` (roadmap:7). It was written as a reliability plan for
an audited stack, not as a plan derived from the product requirements. Most
findings below follow from that rather than being independent mistakes.

Two framings are kept separate, per the acceptance criteria:

- **Disagreement** — roadmap and PRD make incompatible statements, or one omits
  what the other requires while claiming to be the plan (§2).
- **Uncovered** — roadmap task has no PRD coverage at all (§4). Marked
  *uncovered*, never as a bug.

---

## 2. Disagreements between the roadmap and the PRD

### D-01 — Two incompatible phase spines, with no mapping between them

**Category:** sequencing.

- Roadmap spine: Phase 0 blockers (roadmap:31), Phase 1 baseline gate
  (roadmap:47), Phase 2 playback (roadmap:61), Phase 3 dashboard/OAuth
  (roadmap:77), Phase 4 data integrity (roadmap:87), Phase 5 operations
  (roadmap:97). Ordering restated at roadmap:122–132 [V].
- `PRD.md` spine: M0 Research & Setup through M6 Public Release
  (PRD.md:439–451) [V].
- `PRD-DASHBOARD.md` spine: F0 architecture decisions through F4 deferred
  (PRD-DASHBOARD.md:666–701) [V].

**Why this is a disagreement and not a relabeling:** the spines disagree on what
comes first. PRD M5 is "Hardening & Beta", whose completion criterion is
*"Error rate < 1% selama 1 minggu beta"* (PRD.md:448) — a measured
production-quality gate. The roadmap's equivalent gate is four local commands
(roadmap:53) and it defers any error-rate discussion to KPI text it never cites.
PRD M6 is public release (PRD.md:449); the roadmap has no release phase at all,
ending at operational durability (roadmap:97–103) [V].

**Impact:** no roadmap task can be reported against a PRD milestone, so
"roadmap phase N complete" and "PRD milestone complete" can both be true and
describe different states of the product.

---

### D-02 — The PRD's forward schedule (M5 remainder, M6) has no mirror

**Category:** missing items.

- `PRD.md:448` (M5) — remaining work: *"dokumentasi lanjutan, deploy 5 server
  beta (menunggu token Discord)"*.
- `PRD.md:449` (M6) — public listing on top.gg / discords.com, help page,
  support channel [V].
- Roadmap phases 0–5 (roadmap:31–104) contain no beta deployment, no
  documentation task, no release-listing task, and no mention of the five beta
  servers [V].

If the roadmap is meant to be the complete plan, this is a silent scope drop. If
it is deliberately reliability-only, that intent is not stated — §10 "What this
roadmap deliberately does not do" (roadmap:136–141) excludes features,
abstractions, runtime limits, and container config, but says nothing about
release work.

---

### D-03 — The roadmap's definition of done is weaker than the PRD's

**Category:** scope / sequencing.

- Roadmap Phase 1 acceptance: *"Four commands run, real output captured,
  failures listed with file and line"* for `typecheck`, `lint`, `test`, `build`
  (roadmap:53). The gate is HARMONY-021 PASS (roadmap:57) [V].
- PRD milestone criteria are behavioural: M2 — *"Bisa memutar & mengelola
  antrean 20 lagu berturut-turut tanpa error"* (PRD.md:445); M3 — *"Semua AC
  US-04 & US-05 lolos"* (PRD.md:446); M4 — *"Uji simulasi spam/link/badword
  lolos"* (PRD.md:447); M5 — error rate < 1% for one week (PRD.md:448) [V].
- PRD acceptance criteria are user-observable, e.g. US-01 *"Respons awal
  (acknowledge) muncul dalam < 2 detik"* (PRD.md:263), US-02 paging
  (PRD.md:268), US-05 four-step `/setup` (PRD.md:286) [V].

A green Phase 1 gate certifies that the code compiles and unit tests pass. It
does not certify a single PRD acceptance criterion, and the roadmap never
schedules the AC-level pass — so PRD §8 (PRD.md:256–289) has no owner anywhere
in the plan [V].

---

### D-04 — Priority inversion: the roadmap's remaining work is not the PRD's

**Category:** priority.

The PRD marks its own remaining work explicitly. Extracting every non-🟢 status
marker from both PRDs:

| PRD item | PRD status | Cite | In roadmap? |
| --- | --- | --- | --- |
| Sharding not tested with two real processes | 🟡 sebagian | PRD.md:116, :397 | no |
| i18n residual (zod messages in `guildConfigPatchSchema`) | 🟡 sebagian | PRD.md:116, :127–130 | no |
| OAuth never tested with a real Discord account | *"Yang belum"* | PRD.md:114, PRD-DASHBOARD.md:720 | partial (D-06) |
| No end-to-end test | HIGH risk | PRD-DASHBOARD.md:661 | no |
| Takedown contact address | outstanding | PRD-DASHBOARD.md:708–710 | no (D-05) |
| Public privacy policy page | outstanding | PRD-DASHBOARD.md:711–714 | no (D-05) |
| Discord global rate-limit quota unmeasured | *"belum diukur"* | PRD.md:114 | no |

Roadmap's remaining work: disk pressure (roadmap:37), test DB (roadmap:38), DNS
(roadmap:39), Docker path for agents (roadmap:40), baseline commands
(roadmap:53–55), playback failure classification (roadmap:69–71), OAuth audit
(roadmap:81–82), accessibility (roadmap:83), indexes/TTL/retention
(roadmap:91–93), restart/backup/upstream (roadmap:101–103) [V].

**Overlap is one item of seven.** The roadmap's centre of gravity is
infrastructure health; the PRD's is unfinished product claims. Both are
legitimate, but they are different plans and only one is written down as *the*
plan.

---

### D-05 — PRD §12 legal/compliance work is absent from the roadmap entirely

**Category:** missing items. Highest-consequence omission.

`PRD.md` states the section is non-optional: *"Bagian ini **tidak boleh
dilewati** — inilah yang menumbangkan Groovy & Rythm"* (PRD.md:408) [V]. It then
requires, before public release:

- a DMCA takedown contact and a documented source-removal procedure within
  < 48 hours (PRD.md:415);
- a published privacy policy and bot ToS *"sebelum bot publik"* (PRD.md:419);
- Discord bot verification material for > 100 servers (PRD.md:420) [V].

`grep -n -iE "privacy|privasi|tos|takedown"` over
`AUTONOMOUS_DEVELOPMENT_ROADMAP.md` returns no match [V]. Roadmap §10
(roadmap:136–141) does not mention compliance either, so the omission is silent
rather than declared.

`PRD-DASHBOARD.md` independently records two of these as the *only* remaining
work in the dashboard programme (PRD-DASHBOARD.md:708–714, :718–720) [V]. The
PRD side is unambiguous that they are open; the roadmap side is unambiguous that
they are not scheduled.

---

### D-06 — Roadmap Phase 3 dashboard scope is narrower than the dashboard PRD's backlog, and adds an ungrounded task

**Category:** scope.

- Roadmap Phase 3: OAuth2 flow audit (roadmap:81), fix whatever is CRITICAL/HIGH
  (roadmap:82), accessibility pass (roadmap:83) [V].
- `PRD-DASHBOARD.md` §5.3 lists what remains after F0–F3 are "selesai": takedown
  contact (PRD-DASHBOARD.md:708–710), public privacy policy page (:711–714), and
  manual OAuth verification with a real account (:718–720), concluding
  *"Yang tersisa bukan pekerjaan kode"* (:718) [V].
- The OAuth scope also misses the PRD's named risk: `PRD-DASHBOARD.md:8` states
  *"verifikasi OAuth manual belum dilakukan"* and `:661` rates *"Tidak ada uji
  end-to-end"* as HIGH likelihood. A static audit of state/session handling
  (roadmap:81) does not cover that [V].

**In the other direction**, the accessibility task (roadmap:83) has no PRD
basis: searching `PRD-DASHBOARD.md` for `aksesibilitas`, `accessib`, `a11y`,
`WCAG`, or `keyboard` returns **zero** matches [V]. It is grounded in
`AGENTS.md:60–66` and `DESIGN.md:56` (WCAG AA contrast table) instead — a
legitimate basis, but not the PRD. Note also that `PRD.md:402`'s accessibility
NFR targets the bot's Discord embeds, not the web dashboard.

**Impact:** the roadmap adds one dashboard task the PRD does not ask for and
omits two the PRD calls outstanding.

---

### D-07 — A dashboard PRD non-goal is already violated in shipped code, and the roadmap does not notice

**Category:** scope.

- `PRD-DASHBOARD.md` §2.5 lists as a v1 non-goal: *"Memutar atau mengatur musik
  dari web"* (PRD-DASHBOARD.md:184). The section preamble says these limits
  protect privacy and integrity, not time (PRD-DASHBOARD.md:179–180) [V].
- The repository contradicts it [V]:
  - `dashboard/app/api/music/route.ts:25` — `GET` returns live player state;
  - `dashboard/app/api/music/command/route.ts:23` — `POST` accepts commands;
  - `dashboard/lib/musicApi.ts:38–58` — implements `play`, `pause`, `resume`,
    `skip`, `stop`, `loop`, `volume`;
  - `dashboard/app/servers/[guildId]/music/page.tsx` exists as a page.
- `music` does not appear anywhere in the roadmap [V].

This is not a bug report — the feature exists and may be wanted. It is a
document-governance finding: either §2.5 must be revised or the surface removed,
and the roadmap is the plan that should have surfaced the contradiction.
`PRD.md:466` names this exact failure mode as a risk: *"fitur baru hanya masuk
lewat revisi PRD"*.

The sibling non-goal at PRD-DASHBOARD.md:189 (*"Statistik dan grafik `/stats`"*)
**is** respected: the dashboard has four pages and no stats surface [V].

---

### D-08 — "the 16 tables" matches neither the PRD nor the schema

**Category:** missing items / factual.

- Roadmap:91 — *"Review the 16 tables and 20 migrations for missing indexes"*;
  restated as audit fact at roadmap:21 — *"20 migrations applied, 16 tables"* [V].
- `PRD.md` §10 documents **13** tables (counted over PRD.md:370–385) [V].
- `prisma/schema.prisma` declares **15** models at lines 20, 70, 97, 114, 133,
  147, 184, 207, 227, 261, 285, 308, 333, 353, 367 [V].
- Migrations: `ls prisma/migrations | grep -v migration_lock | wc -l` → `20` [V].
  The migration count is correct; the table count is not.

The three counts reconcile only by counting differently: 16 is consistent with 15
Prisma models plus `_prisma_migrations` bookkeeping [I]. If that is the intent it
should be stated, because a data-integrity task scoped as "16 tables" cannot be
verified against a schema declaring 15 and a PRD documenting 13.

---

### D-09 — The PRD's `user_note` table does not exist; notes live in `moderation_case`

**Category:** missing items / data model.

- `PRD.md:376` documents a `user_note` table: `id`, `guild_id`, `user_id`,
  `author_id`, `content`, `created_at` [V].
- `prisma/schema.prisma` has no `UserNote` model; the only occurrence of "note"
  is inside a comment [V].
- The implementation stores notes as moderation cases:
  `src/modules/moderation/repository.ts:148–153` queries
  `moderationCase.findMany({ where: { guildId, targetId: userId, type: 'note' } })` [V].
- `PRD.md:195` documents `/note`, and `PRD.md:417` promises `/privacy` and
  `/data-delete` cover internal notes [V].

The storage decision is defensible and documented in code
(`repository.ts:349` notes `reason` is overwritten for `note` cases) [V]. The
disagreement is that the PRD publishes a table never built, and the roadmap's
Phase 4 task "Review the 16 tables" (roadmap:91) is the natural place to catch
it — but it scopes against the audit's count, not the PRD's model.

---

### D-10 — No roadmap task covers the PRD's performance, capacity, or uptime NFRs

**Category:** missing items.

`PRD.md` §11 states as testable requirements [V]:

- median music command latency < 100 ms, ack < 2 s, playback start < 3 s
  (PRD.md:394);
- one process handling 500 servers / 10,000 members with no degradation above
  20% (PRD.md:395);
- uptime ≥ 99% per month (PRD.md:396).

The roadmap schedules exactly one measurement task, HARMONY-032 (roadmap:71),
measuring Lavalink heap headroom and node behaviour — not command latency, not
capacity, not uptime [V]. PRD §13 repeats the uptime target with a named
instrument, UptimeRobot (PRD.md:432), which the roadmap never mentions.

`PRD.md:451` estimates the whole product at *"~8 minggu"*; the roadmap has no
duration estimates at all, so the two cannot be reconciled on schedule either.

---

### D-11 — Monitoring is required by the PRD, known-unimplemented, and unscheduled

**Category:** missing items.

- `PRD.md:305` names the monitoring stack: *"Prometheus metrics endpoint +
  UptimeRobot"*; `PRD.md:432` uses UptimeRobot as the uptime instrument [V].
- `FINDING_TRIAGE_REPORT.md:356` states the position exactly: *"the endpoint
  exists, the scraper does not. That is a monitoring-placement decision, not a
  defect."* [V]
- The roadmap contains no monitoring task; `prometheus`, `uptime`, and
  `UptimeRobot` do not appear in it [V]. Phase 5 covers restart recovery,
  backup/restore, and upstream tracking only (roadmap:101–103).

Three documents, three positions: the triage calls it a pending decision, the PRD
treats it as a delivered capability, and the roadmap — the document that would
schedule the decision — is silent.

---

### D-12 — The PRD flags sharding as untested; the roadmap has no task to test it

**Category:** missing items.

- `PRD.md:116` and `PRD.md:397` both mark sharding 🟡 with the same limitation:
  *"konfigurasi sharding **belum pernah diuji dengan dua proses sungguhan**"* [V].
- Roadmap Phase 2 is playback reliability (roadmap:61–73) and Phase 4 touches
  Redis `maxmemory` (roadmap:92), but no task runs the two-process test that
  would convert the PRD's 🟡 into 🟢 or into a documented defect [V].

Note the PRD contradicts itself on whether this is even in scope — see §6 item 1.

---

### D-13 — HARMONY-052's framing contradicts the PRD's claimed-fixed state

**Category:** priority framing. Low severity.

- Roadmap:93 (HARMONY-052) — *"Confirm the retention sweep job actually deletes
  what it claims"*, acceptance *"Test proving deletion happens, or a documented
  bug"* [V].
- `PRD.md:418` documents the fix as completed history: both retention paths run
  the same four sweeps from one definition (`runRetentionSweeps`), with `null`
  vs `0` failure semantics, and the historical bug (cron script skipping tickets
  and playback stats) recorded as closed [V].

The task remains valid verification, but its framing ("or a documented bug")
should acknowledge the PRD's claimed state. As written it reads as an open
question when the PRD says it is a regression test.

---

## 3. PRD commitments with no roadmap coverage

Distinct from §4: these are PRD statements with no owner in the plan at all.

| # | PRD commitment | Cite | Roadmap coverage |
| --- | --- | --- | --- |
| G-01 | Survey 10–20 server owners before coding | PRD.md:486; called *"Validasi yang dibutuhkan sebelum coding"* at PRD.md:36 | none |
| G-02 | Decide open questions Q1–Q4 (stack, engine, DB, hosting) | PRD.md:488 | none — all four are settled in code but never recorded as decided |
| G-03 | Public release: top.gg / discords.com listing, help page, support channel | PRD.md:449 | none (see D-02) |
| G-04 | Beta deployment to 5 servers | PRD.md:448 | none (see D-02) |
| G-05 | KPI targets: 50 active servers, 60% 30-day retention, ≥ 500 music commands/day, ≥ 4/5 survey | PRD.md:428–433 | none |
| G-06 | Coverage ≥ 60% for music-queue and permission-check modules | PRD.md:400 | none — PRD.md:448 records ~48% statements overall; no task closes it |
| G-07 | Uptime measured via UptimeRobot | PRD.md:432 | none (see D-11) |
| G-08 | Manual OAuth verification with a real Discord account | PRD.md:114, PRD-DASHBOARD.md:720 | partial (see D-06) |
| G-09 | Takedown contact + public privacy policy page | PRD.md:415, :419, PRD-DASHBOARD.md:708–714 | none (see D-05) |

G-01 and G-02 are marked as prerequisites required *before* coding
(PRD.md:484–491). The code exists, so they were either done without a record or
skipped. The roadmap is the document that should record which.

---

## 4. Uncovered roadmap items (no PRD coverage — not bugs)

Per the acceptance criteria these are marked *uncovered*, not as defects. They
are legitimate engineering work outside the product requirements, and should be
labelled as such so that "roadmap complete" is not mistaken for "PRD complete".

### 4.1 Full task-level coverage table

All 19 roadmap tasks, with coverage verdict:

| Task | Line | Subject | PRD coverage |
| --- | --- | --- | --- |
| HARMONY-010 | :37 | Host disk pressure | **uncovered** — no PRD availability/disk requirement |
| HARMONY-011 | :38 | Test DB / F-01 | **uncovered** — test harness, not a product feature |
| HARMONY-012 | :39 | DNS diagnosis (F-02a) | **uncovered** — host network infrastructure |
| HARMONY-013 | :40 | Docker read-only path for agents | **uncovered** — agent tooling, outside product scope |
| HARMONY-020 | :53 | Baseline typecheck/lint/test/build | **uncovered** — process gate; `PRD.md:400` requires CI lint+test, not this gate |
| HARMONY-021 | :54 | Repair/quarantine failing checks | **uncovered** — same |
| HARMONY-022 | :55 | Module boundary map | **uncovered** — internal architecture exercise |
| HARMONY-030 | :69 | Playback failure taxonomy | **uncovered** — see 4.2 caveat |
| HARMONY-031 | :70 | yt-dlp 403 retry decision | **uncovered** — `PRD.md:413` warns against `ytdl-core`, says nothing on retry policy |
| HARMONY-032 | :71 | Lavalink heap / `-Xmx1G` | **uncovered** — `PRD.md:401` names a 1 GB budget, no measurement task |
| HARMONY-040 | :81 | OAuth2 flow audit | **partial** — `PRD-DASHBOARD.md:405` (state), :412–414 (session); but PRD's open item is manual E2E (D-06) |
| HARMONY-041 | :82 | Fix CRITICAL/HIGH from 040 | **partial** — no PRD equivalent; PRD's residual is a manual test, not a code fix |
| HARMONY-042 | :83 | Dashboard accessibility pass | **uncovered** — grounded in `AGENTS.md:60–66` + `DESIGN.md:56`, not the PRD (D-06) |
| HARMONY-050 | :91 | Index review | **uncovered** — `PRD.md:374` lists one index, no review requirement |
| HARMONY-051 | :92 | Redis TTL / `maxmemory` | **uncovered** — PRDs assume Redis, no eviction requirement |
| HARMONY-052 | :93 | Retention sweep proof | **covered** — `PRD.md:418` claims the fix; task should be reframed (D-13) |
| HARMONY-060 | :101 | Container restart procedure | **uncovered** — `PRD.md:396` requires auto-reconnect, not a runbook |
| HARMONY-061 | :102 | Backup/restore procedure | **uncovered** — no PRD requirement |
| HARMONY-062 | :103 | Upstream version tracking | **covered** — `PRD.md:461` mitigation *"Pin versi, ikuti changelog"* |

**15 uncovered, 2 partially covered, 2 covered — 17 of 19 tasks have no full PRD trace.**

Note the correction at HARMONY-062: the prior version of this report marked it
uncovered. `PRD.md:461` does supply coverage — the §15 risk table mitigates
"dependency Discord berubah (breaking API)" with *"Pin versi, ikuti changelog"*,
which is what upstream tracking implements [V].

### 4.2 Caveat on HARMONY-030 (looks covered, is not)

HARMONY-030 (roadmap:69) classifies failures as "DNS vs 403 vs source unsupported
vs queue empty" with *"structured logging only"*. `PRD.md:167–173` (§6.3) defines
five *user-facing* responses: no results, missing Connect/Speak, unsupported
source, Lavalink node down, and spam cooldown [V].

The two lists do not map 1:1 — permission failures and cooldown are absent from
the roadmap's taxonomy. This is **not** a disagreement, because the roadmap task
is explicitly diagnosability (operator-facing) while §6.3 is the user-facing
contract. It is recorded here so a future worker does not assume HARMONY-030
satisfies §6.3.

### 4.3 Caveat on HARMONY-042 (uncovered but mandated elsewhere)

Accessibility is the one uncovered item that is also required by repo rules.
`AGENTS.md:60–66` mandates the antislop delivery gate before shipping UI, and
`DESIGN.md:56` supplies the WCAG AA contrast table. The task is correctly scoped
to those documents — it simply has no PRD parent, which is why D-06 notes its
priority is unanchored relative to HARMONY-040's CRITICAL findings.

---

## 5. Conflicts with other governing documents (not the PRD)

Reported separately because they are real and actionable, but not
roadmap-vs-PRD. Burying them would hide live coordination damage.

### N-01 — Task ID collisions between the roadmap and the task board

The roadmap allocates `HARMONY-041` and `HARMONY-042` to dashboard work
(roadmap:82–83). `agent/TASK_BOARD.md` already assigns the same identifiers to
different work [V]:

| ID | Roadmap scope | Task board scope (TASK_BOARD.md:20–21) |
| --- | --- | --- |
| HARMONY-041 | *"Fix whatever HARMONY-040 marks CRITICAL or HIGH"* — dashboard engineer | *"R-01 dashboard one-retry error contract (F-02b)"* — dashboard engineer |
| HARMONY-042 | *"Accessibility pass on dashboard surfaces"* — dashboard engineer | *"R-02 harmony_test DB + loud-failure guard (F-01)"* — **database engineer** |

Two further duplications:

- Roadmap `HARMONY-011` (roadmap:38, F-01 test DB) is carried on the board as
  `HARMONY-042` (TASK_BOARD.md:21) [V].
- Roadmap `HARMONY-013` (roadmap:40, Docker path proposal) duplicates board
  `HARMONY-047` (TASK_BOARD.md:26, *"R-07 docker-socket-proxy design + staged
  deploy"*) [V].

**Impact:** an agent told to "do HARMONY-042" can perform either the a11y pass or
the test-database work, and both readings are defensible from a document that
looks authoritative. Two different owners are named for one identifier.

### N-02 — The roadmap's blocker list is stale relative to the triage report

- Roadmap §1: *"The real blockers are now F-01 through F-05"* (roadmap:27);
  Phase 0 covers F-01, F-02, F-03, F-05 (roadmap:37–40) [V].
- `FINDING_TRIAGE_REPORT.md:25` **withdraws F-04** as *"non-finding, bad probe"*;
  the correct behaviour is `metrics.prometheus.enabled: false` at
  `lavalink/application.yml:171–174` [V].
- `FINDING_TRIAGE_REPORT.md:27` adds **F-06, CRITICAL** — root password exposed
  in chat and stored in plaintext (`:488`), needing operator action. The board
  carries it as `HARMONY-006`, status BLOCKED, owner `operator`
  (TASK_BOARD.md:19) [V].

The roadmap's highest-severity open item is therefore absent from its phase plan,
and one item it treats as a blocker has been withdrawn. Timestamps explain it —
roadmap created 07:45Z (roadmap:6), triage reported 08:20Z
(FINDING_TRIAGE_REPORT.md:7) — so the roadmap is stale by construction, not
wrong when written. It still needs reconciliation before execution as written.

### N-03 — F-02 is two independent defects; the roadmap schedules one

- Roadmap:39 (HARMONY-012) — *"Diagnose intermittent discord.com EAI_AGAIN in the
  dashboard (F-02). Check Docker DNS, upstream resolver, MTU."* Owner: devops [V].
- `FINDING_TRIAGE_REPORT.md:190–238` (§3b) — the dashboard error contract
  (`dashboard/lib/discord.ts:53–81`, callers assuming `null`, zero `error.tsx`
  boundaries) is a **separate application defect**, fixable independently of the
  DNS loss (§3a). The DNS fix itself needs a maintenance window and container
  restart [V].

Under the roadmap, HARMONY-012 is a devops diagnosis and would not produce the
application-side retry fix. HARMONY-041 is scoped to OAuth findings only, so the
F-02b contract fix has no roadmap home. The board has since split it correctly
(`HARMONY-041` R-01 and `HARMONY-044` R-04, TASK_BOARD.md:20, :23) — but the
roadmap still describes one task.

### N-04 — HARMONY-011's criteria omit the loud-failure guard

- Roadmap:38 (HARMONY-011) acceptance: *"Either `harmony_test` role/database
  exists and `npm run test` connects, or tests are marked skipped with a
  documented reason. No silent failures."* [V]
- `FINDING_TRIAGE_REPORT.md:571–574` (§9): the deeper F-01 problem is that the
  suite *silently tolerates* an unreachable database. *"Provisioning the
  database removes the log noise; only a loud-failure guard removes the defect."*
  The same section notes only **1 of 133** test files mocks the DB module, so 132
  get the real client [V].

HARMONY-011's criteria would accept provisioning alone, leaving the
"suite lies about its dependencies" defect intact — and the Phase 1 gate
(roadmap:57) would then certify Phase 2 against an untrustworthy baseline.

### N-05 — Shipped data models with no PRD entry

`prisma/schema.prisma` declares `Giveaway` (line 333), `GiveawayEntry` (line
353), and `ServerBackup` (line 367) [V]. Searching both PRDs for `giveaway` or
`backup` returns **zero** matches [V]. These are shipped models with no PRD
entry — the same governance failure `PRD.md:466` names as a risk. The roadmap
never mentions them, so nothing in the current plan surfaces the gap.

---

## 6. PRD-internal inconsistencies the roadmap inherits without resolving

Not roadmap-vs-PRD, but they make "which document is authoritative" undecidable
for a worker reading the roadmap.

1. **Sharding is simultaneously won't-do and done.** `PRD.md:55` defers it until
   > 2,500 servers; `PRD.md:512` lists it under *"Won't (v1)"*; `PRD.md:116` and
   `PRD.md:397` describe it as runnable with one named limitation [V].
2. **`PRD.md:402` promises *"tanpa asumsi bahasa selain ID pada v1"*, while
   `PRD.md:116` documents a completed ID/EN i18n programme** [V]. The i18n work
   postdates the NFR text, which was never revised.
3. **`PRD.md:443` (M0) still says *"deploy ke server test menunggu token
   Discord"*, while `PRE_DEVELOPMENT_AUDIT.md:155–168` records the bot running
   and healthy** [V]. The roadmap's §1 is closer to runtime truth than the PRD's
   milestone table.
4. **`PRD.md:451` estimates ~8 weeks total; `PRD-DASHBOARD.md` documents a whole
   additional programme (F0–F3, 10 architecture decisions)** the estimate never
   accounted for [V] [I].

---

## 7. Roadmap claims checked against the repository

Recorded so the report distinguishes verified statements from assumptions. Each
was checked because the roadmap asserts it as fact.

| Roadmap claim | Cite | Result |
| --- | --- | --- |
| `-Xmx1G` is set in compose | :73 | **TRUE** — `docker-compose.yml:158`; also `deploy/casaos/docker-compose.yml:195` |
| `20 migrations` | :21, :91 | **TRUE** — 20 migration directories |
| `16 tables` | :21, :91 | **FALSE as stated** — 13 in PRD, 15 in schema (D-08) |
| Lavalink 4.2.2 / LavaPlayer 2.2.6 / youtube-plugin 1.18.2 | :103 | **TRUE but container-sourced** — plugin `1.18.2` at `lavalink/application.yml:113`; the other two come from `PRE_DEVELOPMENT_AUDIT.md:126–131` image inspection, not from repo config |
| yt-dlp is a real playback path | :64, :70 | **TRUE** — `lavalink/application.yml:89–103` enables `lavasrc.sources.ytdlp` with rationale; `README.md:1299–1324` documents a measured run |
| Redis `maxmemory` is `0` | :92 | **NOT VERIFIED** — runtime container state; the repo sets no `maxmemory` directive and the audit did not record it |
| Dashboard F1–F3 "selesai" (via PRD) | PRD-DASHBOARD.md:681, :688, :696 | **TRUE** — 13 test files in `dashboard/tests/`; `dashboard/package.json:17` provides `test:coverage` |
| Dashboard has "144 tes di 10 file" | PRD.md:114, PRD-DASHBOARD.md:717, :779 | **STALE** — 13 test files exist now, not 10 |

The last row is a PRD-side staleness the roadmap inherits by omission: it repeats
no test counts, so it neither corrects nor propagates the error.

---

## 8. Points of agreement (verified, no finding)

For completeness, where the roadmap and PRDs do align:

- Roadmap §10 "does not schedule new features" (roadmap:138) is consistent with
  `PRD.md:466` (scope-creep risk) and §3.2 non-goals [V].
- HARMONY-040's audit points (state, redirect URI, session) match
  `PRD-DASHBOARD.md:405` (state validation) and `:412–414` (session cookie
  design) [V].
- HARMONY-052's retention concern matches PRD §12 retention rules
  (`PRD.md:418`), subject to the reframing in D-13 [V].
- HARMONY-062's version list matches the audited stack
  (`PRE_DEVELOPMENT_AUDIT.md:126–131`) [V].
- Roadmap standing rule 6 — containers are operator actions (roadmap:114–115) —
  matches the audit's own constraint discipline (`PRE_DEVELOPMENT_AUDIT.md:53–55`) [V].
- Roadmap's *"Redis and Lavalink are down is no longer a blocker"*
  (roadmap:25–27) matches the audit's withdrawn-claims table
  (`PRE_DEVELOPMENT_AUDIT.md:24–29`) [V].
- Roadmap §1 container health table (roadmap:17–23) is corroborated service by
  service by `PRE_DEVELOPMENT_AUDIT.md:326–335` [V].

---

## 9. Recommendations

Ordered cheapest-first. None is executed by this task; they are proposals.

1. **Add a traceability table to the roadmap** mapping Phase 0–5 to PRD M0–M6 and
   dashboard F0–F4, with a "not covered by PRD" column populated from §4.1. One
   table resolves D-01 and makes every later finding self-checking. Owner:
   harmony-product-manager.
2. **Resolve the two ID collisions before any Phase 3 dispatch** (N-01).
   Re-number the roadmap's Phase 3 tasks or the board's R-01/R-02 so one
   identifier means one scope and one owner. Owner: harmony-orchestrator.
3. **Reconcile the blocker list with the triage report** (N-02): drop F-04, add
   F-06 CRITICAL with its operator dependency, re-date the roadmap header.
   Owner: harmony-orchestrator.
4. **Fix HARMONY-011's acceptance criteria to require the loud-failure guard**
   (N-04), so the Phase 1 gate cannot pass on a suite that lies about its
   dependencies.
5. **Correct the table count and scope Phase 4 against `prisma/schema.prisma`**
   (D-08), and add the `user_note` divergence (D-09) as a data-model finding for
   harmony-database-engineer.
6. **Decide the dashboard music question and write the decision down** (D-07):
   revise `PRD-DASHBOARD.md` §2.5 or schedule removal. A non-goal that shipped
   silently is exactly what `PRD.md:466` warns about.
7. **Add the PRD §12 legal deliverables as an explicit phase** before any public
   release (D-05, G-09). Non-code tasks with clear acceptance criteria, currently
   ownerless.
8. **Add one AC-level verification task per PRD milestone** (D-03) so a green
   Phase 1 gate is not mistaken for a green product.
9. **Schedule the two measured NFRs** — uptime via UptimeRobot and command
   latency/capacity (D-10, D-11) — or record a decision to defer them.
10. **Fix the stale "144 tests in 10 files"** in both PRDs (§7) and add
    `Giveaway`/`GiveawayEntry`/`ServerBackup` to `PRD.md` §10 or record them as
    deliberate scope (N-05).
11. **Reframe HARMONY-052** as a regression test against the PRD's claimed state
    (D-13) rather than an open question.

---

## 10. Report fields

**IMPLEMENTATION:** documentary audit only. Compared the roadmap task-by-task
against both PRDs, the two audit reports, and the repository. Produced this
report; no other file touched.

**TESTS EXECUTED:** read-only document and repository inspection. Commands used:
`git rev-parse --abbrev-ref HEAD`, `git log --oneline -3`, `git status --porcelain`,
`git ls-files --error-unmatch`, `wc -l/-c`, `grep -n/-c/-rn`, `sed -n`,
`awk`, `ls`, `find`, and `wc -l` over `prisma/migrations`. No test suite was run;
no code was executed.

**TEST RESULTS:** baseline confirmed as `e4daeb0` on `fix/ci-lint-config`.
`agent/plans/` and `agent/reports/` are untracked, so this report is a new
untracked file. All cited file+line references were read directly from the files
listed in §1. Table and model counts were produced by command, not by eye.

**SECURITY IMPACT:** none — read-only audit. No credential, token, or secret
value was read or reproduced. `FINDING_TRIAGE_REPORT.md` F-06 (exposed root
password) is referenced by ID only; no value appears in this report.

**PERFORMANCE IMPACT:** none.

**RISKS:**

1. Line numbers cite the files as of `e4daeb0`. `PRD.md` is a living document
   (§19 changelog) and lines will drift.
2. D-02 and D-05 severity assumes the roadmap is meant to be the complete active
   plan. If the operator intends it as reliability-only, both downgrade to
   "scope statement missing" rather than missing work.
3. F-06 (`FINDING_TRIAGE_REPORT.md:488`) is not a roadmap item and is outside
   this audit's scope, but it remains the highest-severity open item in the
   reports and needs operator action independently.
4. "Disagreement" is a judgement about intent where a document is silent rather
   than contradictory; §4 exists to keep that distinction explicit.

**BLOCKERS:** none.

**BRANCH:** `fix/ci-lint-config`

**COMMIT:** none made. The report is uncommitted work, consistent with the
convention recorded at `PRE_DEVELOPMENT_AUDIT.md:350`.

**RECOMMENDATION:** The audit is complete; the underlying consistency question
is **FAIL**. Three decisions are needed from the operator before the roadmap can
be executed as written: (1) confirm whether the roadmap is the complete plan or
reliability-only — if complete, add PRD §12 obligations (D-05) and the M5/M6
remainder (D-02); (2) approve re-numbering to clear the HARMONY-041/042
collisions (N-01); (3) decide whether the dashboard music surface is intended
(D-07), since it currently ships against an explicit non-goal.

---

**Verdict: FAIL.** The roadmap and the PRDs are each internally coherent and
well-argued, but they are not the same plan. The roadmap never cites either PRD,
schedules one of the PRD's seven open items, and omits the compliance work the
PRD calls non-optional. 13 disagreements, 5 non-PRD document conflicts, and 14
uncovered tasks are documented above with file and line on both sides.
