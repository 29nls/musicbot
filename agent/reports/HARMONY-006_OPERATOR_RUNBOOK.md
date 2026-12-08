# HARMONY-006 — F-06 operator runbook (credential exposure)

Task ID: HARMONY-006
Agent: harmony-security-engineer (runbook), orchestrated by harmony-orchestrator
Baseline commit: `e4daeb0` (`fix/ci-lint-config`)
Status: **BLOCKED — operator action only. Zero remediation steps executed by any agent.**
Evidence input: `agent/reports/FINDING_TRIAGE_REPORT.md` §7; live state checked 2026-12-05.

No credential value appears in this file. The exposed value must never be pasted into
Discord, a shell command line, a report, or a ticket.

## Verified live state

- `messages.id = rowid`; id 319 = `user`, content length 1428; id 394 = `assistant`,
  content length 3523. Both `compacted=1`, `_compressed_summary=1`.
- DB is live in WAL mode: `state.db` grew during analysis (18,952,192 → 19,120,128 B),
  `-wal` 4,140,632 B, `-shm` 32,768 B. The gateway holds it open.
- Two FTS5 external-content indexes mirror `content`: `messages_fts` and
  `messages_fts_trigram`. Redacting the base rows without rebuilding both leaves the
  literal in index shadow pages; `VACUUM` copies those pages forward.
- The earlier plan's "remove the `-wal`/`-shm` files" step is unsafe while the gateway
  holds the DB open. It is replaced below by a quiesce + TRUNCATE checkpoint.

## Operator runbook (ordered)

1. **Rotate the root password now**, out-of-band (console/IPMI or an existing key-based
   session). New high-entropy value, never reused. Never type old or new value into
   Discord, a ticket, a shell command line, or a file.
2. Set `PermitRootLogin prohibit-password` in sshd config; use SSH keys or a scoped sudo
   user. Reload sshd per your own maintenance policy.
3. Review auth logs over the exposure window (root logins, source IPs, `last`/`lastb`) by
   count and IP only. Widen the response on any unexpected success.
4. Rotate any other credential that shared or resembled the exposed value.
5. **Quiesce the gateway** for the DB work. Identify holders with `lsof`/`fuser` on the DB
   path. No `kill -9`. If no window is possible, stop here; steps 7–10 will fail busy and
   remain BLOCKED.
6. Do not create an unencrypted backup of the pre-purge DB. If a safety copy is
   unavoidable, encrypt it at rest, restrict access, and add its path to the step 12 purge
   list. Preferred: take the clean backup only after step 10.
7. Open an interactive `sqlite3` session with shell history disabled and run
   (the literal is never typed; only these parameters and the marker):

   ```
   .parameter init
   .parameter set @marker '[REDACTED: credential removed]'
   .parameter set @r1 319
   .parameter set @r2 394
   BEGIN IMMEDIATE;
   UPDATE messages
      SET content = @marker,
          display_metadata = '{}'
    WHERE id IN (@r1, @r2);
   COMMIT;
   INSERT INTO messages_fts(messages_fts) VALUES('rebuild');
   INSERT INTO messages_fts_trigram(messages_fts_trigram) VALUES('rebuild');
   ```

   `@r1`/`@r2` are row ids, not secrets. `display_metadata` is overwritten defensively
   because it can hold a rendered copy of the message.
8. `PRAGMA wal_checkpoint(TRUNCATE);` — read the result tuple `(busy, log, checkpointed)`.
   `busy=1` means stop; do not proceed and do not delete WAL/shm.
9. `VACUUM;` outside any transaction, then `PRAGMA wal_checkpoint(TRUNCATE);` again,
   because VACUUM writes a new WAL.
10. WAL/shm: a clean close of the last connection removes them. Only if they persist with
    `-wal` size 0 and `lsof` reports no holders may you remove them, explicitly, with the
    evidence recorded. Never unlink while open.
11. Take a post-purge consistent backup with `.backup` (not `cp`) once verification passes.
12. Backup/copy search (paths and sizes only, no content):

    ```
    find /home/flowpa /root /var/backups /tmp /opt -xdev \
      \( -name 'state.db' -o -name 'state.db-*' -o -name 'state.db.*' -o -name 'state.db*.bak' \) \
      -printf '%p %s %TY-%Tm-%Td\n' 2>/dev/null
    ```

    Also enumerate Hermes backup/export dirs, `sessions/`, `logs/`, `cache/`, PVE/rsync
    snapshots, and other profiles' DBs. Any copy predating step 7 is plaintext-bearing:
    redact identically or securely destroy it, with a written path list.
13. Record an incident evidence file (for example `agent/reports/HARMONY-006.md`):
    discovery source, exposure start, rotation timestamp UTC, revocation confirmation,
    auth-policy change, redaction timestamp, FTS rebuild confirmation, both checkpoint
    results, WAL/shm disposition, backup-search path list, residual Discord-cache risk,
    operator identity. No credential value. Move HARMONY-006 to DONE only with this
    evidence attached.

## Verification (booleans only)

Inside the same sqlite3 session, enter the private probe interactively with echo off. It is
never stored in a file, shell history, argv, or this report:

```sql
SELECT
 (SELECT count(*) = 2 FROM messages WHERE id IN (319,394))                                 AS rows_intact,
 (SELECT count(*) = 2 FROM messages WHERE id IN (319,394) AND content = @marker)            AS content_redacted,
 (SELECT max(length(content)) < 100 FROM messages WHERE id IN (319,394))                   AS lengths_collapsed,
 (SELECT count(*) = 0 FROM messages WHERE instr(coalesce(content,''),@probe) > 0)          AS no_plaintext_content,
 (SELECT count(*) = 0 FROM messages WHERE instr(coalesce(display_metadata,''),@probe) > 0) AS no_plaintext_metadata;
```

Outside SQL:

```
[ ! -s "$DB-wal" ] && echo wal_empty=1 || echo wal_empty=0
lsof "$DB" >/dev/null 2>&1 && echo db_open=1 || echo db_open=0
```

Expect `1` on all six. A literal-free variant is the first three SQL columns plus the
backup search; that is sufficient to attest redaction status without handling the private
value.

## Residual risk

- Purge without rotation is useless; rotation without purge leaves plaintext at rest.
- Skipping either FTS rebuild leaves the literal in index pages even after VACUUM.
- Passing the literal to `grep`/`printf`/a command line re-exposes it via shell history
  and `ps`.
- Deleting WAL/shm while the gateway is open risks transaction loss or corruption.
- Discord client caches and exports on every device that rendered the channel are outside
  host control; rotation is the only real remediation.

## Status

HARMONY-006 remains **BLOCKED** until the operator executes the runbook and attaches the
evidence file. BLOCKED is not PASS.
