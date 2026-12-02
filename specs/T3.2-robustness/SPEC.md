# T3.2 — Robustness pass

| | |
|---|---|
| **Phase** | 3 — Quality and release |
| **Covers** | NFR-2 |
| **Depends on** | [T2.1](../T2.1-ingest-command/SPEC.md) – [T2.5](../T2.5-followup-gmail-draft/SPEC.md) |
| **Blocks** | T3.4 |
| **Files** | `tests/robustness/` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Show that bad or unusual input never crashes the tool and never corrupts the store.

## Cases

Each case is an automated test unless marked manual.

| # | Case | Expected behaviour |
|---|------|--------------------|
| R1 | A note without read permission | Skipped with "permission denied"; other files ingested (on Windows, set the file ACL to deny read) |
| R2 | UTF-16 encoded note | Skipped with "file is not text" (NUL bytes), or read correctly if a UTF-16 BOM is detected |
| R3 | UTF-8 note with a BOM | Parsed the same as without the BOM |
| R4 | CRLF line endings | Parsed the same as LF; line numbers correct |
| R5 | A note larger than 5 MB | Skipped with "file too large" |
| R6 | A folder of 1,000 generated notes (≈ 5,000 items) | Ingest finishes in under 5 s; `list` in under 1 s |
| R7 | `store.json` with broken JSON | `STORE_ERROR`, exit 2; file not overwritten |
| R8 | `store.json` with a valid JSON but a wrong shape | Same as R7 |
| R9 | Leftover `store.json.tmp` and a stale lock file | Next command works normally |
| R10 | CLI `done` and API `POST /done` on different items at the same moment | Both changes saved |
| R11 | Home folder not writable | `STORE_ERROR` with the path, exit 2 |
| R12 | Very long task text (5,000 characters) | Stored; `list` cuts it to the terminal width |
| R13 | Non-Latin names and tasks (e.g. "Zoë", "प्रिया") | Stored and matched correctly |
| R14 | Gmail connector very slow | Times out after 15 s with `GMAIL_ERROR`; store not changed |
| R15 | Process killed during a store write (manual) | Store is either the old version or the new one, never half-written |

## Generator

`tests/helpers/generateNotes.js count folder` writes `count` notes with random attendees, a mix of valid and duplicate items, and about 5% malformed files. It uses a fixed seed so runs are repeatable.

## Done when

R1 – R14 pass in CI on all three operating systems. R15 has been done by hand and the result is recorded in [T3.4](../T3.4-acceptance-signoff/SPEC.md).
