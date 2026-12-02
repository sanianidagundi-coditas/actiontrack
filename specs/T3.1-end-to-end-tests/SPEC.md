# T3.1 — End-to-end tests

| | |
|---|---|
| **Phase** | 3 — Quality and release |
| **Covers** | requirement.md §9 (acceptance criteria) |
| **Depends on** | All Phase 2 tasks |
| **Blocks** | T3.4 |
| **Files** | `tests/e2e/`, `tests/api/` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Prove the whole tool works from the outside, the way a user runs it: the real CLI as a separate process, and the real Express app over HTTP.

## Test levels

| Level | Tool | What it covers |
|-------|------|----------------|
| Unit | `node:test` | Specified in each Phase 1–2 task |
| API | `node:test` + `supertest` against `createApp()` | Every route, success and error cases |
| End-to-end | `node:test` running `node bin/actiontrack.js …` with `child_process.execFile` | The full user flow |

## End-to-end setup

Each test file:

- creates a temporary `ACTIONTRACK_HOME` (`tests/helpers/tempHome.js`) and removes it afterwards;
- sets `ACTIONTRACK_TODAY=2026-12-02`, `NO_COLOR=1`;
- copies `tests/fixtures/notes/` to a temporary folder (so tests never change the fixtures);
- for follow-up tests, starts the fake Gmail MCP server from T2.5 and points `GMAIL_MCP_URL` at it.

Helper:

```js
const { code, stdout, stderr } = await run(["list", "--status", "overdue"], { env });
```

## Main scenario (`tests/e2e/full-flow.test.js`)

| Step | Command | Check |
|------|---------|-------|
| 1 | `ingest <fixtures>` | Exit 0; summary matches `expected-ingest.json`; four malformed files listed as skipped |
| 2 | `list` | All items; overdue rows marked `OVERDUE` |
| 3 | `list --owner "Priya Shah" --status open` | Only Priya Shah's open items |
| 4 | `list --status overdue` | Only overdue items |
| 5 | `list --due-before 2026-12-01` | Only items due before that date; none without a date |
| 6 | `done <id of "send the revised quote">` | Exit 0; confirmation message |
| 7 | `ingest <fixtures>` again | 0 added; the item is still done |
| 8 | `followup Priya` | Exit 1; error lists both Priyas |
| 9 | `followup "Priya Shah" --dry-run` | Prints the email; fake MCP server received **no** calls |
| 10 | `followup "Priya Shah"` | Exit 0; fake server received exactly one `create_draft` call and no other calls |
| 11 | `followup unassigned` | Exit 1 |
| 12 | `followup "Arjun Mehta"` after marking all his items done | Exit 0; "no open action items"; no MCP call |

## API scenario (`tests/api/full-flow.test.js`)

The same flow through `POST /api/ingest`, `GET /api/items`, `POST /api/items/:id/done` and `POST /api/followups`, with `ACTIONTRACK_NOTES_ROOT` set to the temporary notes folder.

## Mapping to acceptance criteria

| Acceptance criterion (requirement.md §9) | Steps |
|------------------------------------------|-------|
| Ingest handles all note types without crashing and reports skipped files | 1 |
| `list` filters correctly and marks overdue items | 2 – 5 |
| `done` updates status and it survives re-ingest | 6, 7 |
| `followup` creates one draft and sends nothing | 9, 10 |
| Two owners with the same first name are kept apart or flagged | 3, 8 |

## Coverage

`npm run test:coverage` must show at least **90% line coverage** of `src/core`. CI fails below that.

## Done when

All end-to-end and API tests pass in CI on Windows, macOS and Linux, and coverage is at or above 90%.
