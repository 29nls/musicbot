# HARMONY-021 / HARMONY-022 Integration Report

TASK IDs: HARMONY-021 (dependency security patch), HARMONY-022 (channel-obfuscation hardening)
AGENT: harmony-orchestrator (integration), with HARMONY-021 work and HARMONY-022 work executed by delegated specialists
OBJECTIVE: Apply the owner-approved patch wave and the obfuscated-channel backup hardening, verify every gate, and integrate without touching `main`, without deploy/restart, and without changing credentials.
BASELINE COMMIT: `e4daeb0`
DATE: 2026-12-06

## Result summary

| Item | Worktree verification | Main working tree |
|---|---|---|
| HARMONY-021 dependency patch | PASS | Applied and committed; audit/lock verified |
| HARMONY-022 obfuscation hardening | PASS | Applied and committed (`fd81514`) |
| Root typecheck/lint/tests/build | PASS (133 files, 2261 tests) | typecheck/lint PASS; 133 files / 2263 tests PASS; build BLOCKED (root-owned `dist`) |
| Dashboard typecheck/lint/tests/build (patched tree) | PASS | Typecheck PASS; tests/build BLOCKED by root-owned `dashboard/node_modules`/`.next` |
| `npm audit` root | 0 critical, 0 high, 10 moderate | 0 critical, 0 high, 10 moderate |
| `npm audit` dashboard | 0 critical, 0 high, 10 moderate | 0 critical, 0 high, 10 moderate |

The 10 remaining moderate findings are dev-tool findings (eslint/typescript-eslint/minimatch/fast-uri/config-array), not runtime dependencies.

## HARMONY-021

Changed files:
- `package.json`, `package-lock.json`
- `dashboard/package.json`, `dashboard/package-lock.json`
- `dashboard/lib/serverDeps.ts` (pre-existing build blocker, see below)
- `dashboard/tests/configWriteSecurity.test.ts` (same blocker)

Versions:
- Root: discord.js 14.27.0 -> 14.28.1; zod 4.6.5 -> 4.6.7; prisma/@prisma/client 7.10.0 -> 7.10.1; ioredis 6.0.0 -> 6.1.1; vitest 5.0.3 -> 5.1.2; pino 10.3.1 -> 10.4.0; transitive undici 6.29.0 -> 6.29.2; cross-spawn 7.0.6 -> 7.1.2; effect 3.20.0 -> 3.22.6 (override); postcss 8.5.28 -> 8.5.34 (override); deepmerge-ts 7.1.5 -> 8.0.2; mysql2 3.15.3 -> 3.24.4.
- Dashboard: next 15.5.27 -> 15.5.29; react/react-dom 19.3.0 -> 19.3.1; zod -> 4.6.7; prisma/@prisma/client -> 7.10.1; vitest -> 5.1.2; cross-spawn 7.0.6 -> 7.1.2; effect 3.20.0 -> 3.22.6 (override); postcss 8.4.31 -> 8.5.34 (override); deepmerge-ts -> 8.0.2; mysql2 -> 3.24.4.

Commands actually executed in `/home/flowpa/.hermes/kanban/workspaces/HARMONY-021`:
- `npm install --no-audit --no-fund` (root) -> exit 0
- `npm update undici cross-spawn --no-audit --no-fund` (root) -> exit 0
- `npm install --no-audit --no-fund` (dashboard) -> exit 0 after one ENOSPC retry
- `npm update cross-spawn --no-audit --no-fund` (dashboard) -> exit 0
- `npm run typecheck` (root) -> exit 0
- `npm run lint` (root) -> exit 0
- `npm test` (root) -> exit 0; 133 files, 2261 tests passed
- `npm run build` (root) -> exit 0
- `npm run typecheck` (dashboard) -> exit 0 after fixing pre-existing `loggingEvents` literals
- `npm run lint` (dashboard) -> exit 0
- `npm test` (dashboard) -> exit 0; 13 files, 175 tests passed
- `npm run build` (dashboard) -> exit 0 (Next 15.5.29, with postcss 8.5.34 override)
- `npm audit --json` (both) -> 10 moderate, 0 high, 0 critical each

Pre-existing build blocker: `dashboard/lib/serverDeps.ts` and `dashboard/tests/configWriteSecurity.test.ts` constructed `GuildConfig` literals without the required `loggingEvents` field introduced at `e9d3c6a` (`src/modules/config/types.ts:45`). The two literals were byte-identical to baseline. Added `loggingEvents: null` to both; this matches `GuildConfigService.defaultsFor()`. This is a two-line source fix required to make the approved dependency patch verifiable, not a dependency upgrade.

## HARMONY-022

Changed files (verified in worktree):
- `src/modules/serverbackup/mapping.ts` (+9/-1)
- `tests/serverBackupMapping.test.ts` (+12/-1)

Behavior: `buildSnapshot()` now filters both categories and non-category channels whose `flags.bitfield` contains `ChannelFlagsBitField.Flags.ChannelObfuscated` (131072). The helper tolerates fixtures without `flags`. Restore behavior unchanged. New regression test adds one hidden category and one hidden text channel, asserts both are omitted while visible category/text channel remain.

Commands actually executed in `/home/flowpa/.hermes/kanban/workspaces/HARMONY-022`:
- `npx vitest run tests/serverBackupMapping.test.ts` -> exit 0; 7/7 tests passed
- `npm run typecheck` -> exit 0 (using a temporary symlink to the main tree's `node_modules`; no source changes)
- `npm run lint` -> exit 0

Integration result: the ownership issue was corrected by the operator (`chown -R flowpa:flowpa src/modules/serverbackup` and `.git/objects`). The patch was re-checked with `git apply --check`, applied to `/home/flowpa/musicbot`, and committed as `fd81514`. Main-tree verification then passed: `npx vitest run tests/serverBackupMapping.test.ts` (7/7), `npm run typecheck`, `npm run lint`, and the full root suite (133 files / 2263 tests). Root `npm run build` could not run because `dist/` is still `root:root` (`EACCES` on cleanup); the patched worktree build passed.

## Integration state

- HARMONY-021 patch is committed in the main working tree as `632eb8f` (dashboard `loggingEvents`) and `4dcea10` (dependency patch).
- HARMONY-022 patch is committed as `fd81514`.
- The working tree is on `fix/ci-lint-config`; no merge to `main` was performed.
- Main working tree still contains the pre-existing voice `ensurePlayer()` fix (uncommitted, 9 lines) and its regression test (22 lines); this integration did not touch those files.
- Root build in the main checkout remains BLOCKED because `dist/` is `root:root`; the patched worktree's root and dashboard builds passed.
- No deploy, restart, migration, credential change, or `git reset` was performed.

## Security impact

Positive: removes all critical and high findings from both npm trees, including the Next Image Optimization/SVG RCE advisory via next 15.5.29, cross-spawn command injection via 7.1.2, undici via 6.29.2, and the effect/postcss transitive advisories via explicit overrides. Dashboard remains loopback-only, but that is defense in depth, not the fix.

Residual: 10 moderate dev-tool advisories per tree; no critical/high. Build-time override of `postcss` 8.5.34 was validated by a successful Next 15.5.29 production build in the patched worktree. Build-time override of `effect` 3.22.6 was validated by Prisma generation during typecheck and by the root test/build gates.

## Performance impact

No runtime code change in HARMONY-021. HARMONY-022 adds one bitfield check per cached channel/category during snapshot construction only; negligible.

## Risks

- HARMONY-022 is committed and active in the main working tree; backups now skip obfuscated channels.
- Main root build cannot run as `flowpa` while `dist/` is root-owned; the patched worktree build passed.
- Main dashboard tests/build cannot run as `flowpa` because `dashboard/node_modules` and `dashboard/.next` contain root-owned artifacts; the patched worktree build is the source of the PASS result.
- Main package files are patched but `node_modules` still reflects the old lock; run `npm install` before using the main checkout.
- Changes are committed on `fix/ci-lint-config`; no commit exists on `main`.

## Branch / commit

- Branch: `fix/ci-lint-config`
- Commits: `fd81514` (HARMONY-022), `632eb8f` (dashboard `loggingEvents`), `4dcea10` (HARMONY-021 dependency patch)
- Baseline: `e4daeb0`
- Patches retained for audit: `agent/patches/HARMONY-021-deps.patch`, `agent/patches/HARMONY-022-obfuscation.patch`

## Recommendation

1. Run `chown -R flowpa:flowpa /home/flowpa/musicbot/dist` (and `dashboard/.next`, `dashboard/node_modules` if dashboard build is needed) so the main checkout can execute `npm run build`; the worktree build already passed.
2. Run `npm install` in the main root and dashboard to align `node_modules` with the committed lockfiles before the next deploy.
3. Keep the 10 moderate dev-tool findings open; do not run `npm audit fix --force`.
4. Deploy remains BLOCKED: no restart/redeploy was performed, and C5/R-13 gateway activation still requires the operator maintenance window.
