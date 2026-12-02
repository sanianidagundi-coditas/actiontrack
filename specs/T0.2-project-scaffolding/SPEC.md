# T0.2 — Project scaffolding

| | |
|---|---|
| **Phase** | 0 — Decisions and setup |
| **Covers** | NFR-4, NFR-5, NFR-6 |
| **Depends on** | [T0.1](../T0.1-open-questions/SPEC.md) (storage decision D4) |
| **Blocks** | All Phase 1–3 tasks |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Create the Node project, the folder layout, configuration loading, the shared error types, a CLI entry point with stub commands, and CI on three operating systems.

## Runtime and language

- Node.js 20 LTS or later, JavaScript with ES modules (`"type": "module"`).
- Express 5 for the HTTP API.

## Dependencies

| Package | Purpose |
|---------|---------|
| `express` ^5 | HTTP API |
| `commander` ^12 | CLI parsing, subcommands, `--help` |
| `gray-matter` ^4 | YAML front matter in notes |
| `chrono-node` ^2 | Written-date parsing (fallback only, see T1.4) |
| `date-fns` ^3 | Date arithmetic and formatting |
| `proper-lockfile` ^4 | Lock on the store file |
| `picocolors` ^1 | Terminal colours; respects `NO_COLOR` |
| `cli-table3` ^0.6 | Table output for `list` |
| `zod` ^3 | Validating API input, config and the store file |
| `@modelcontextprotocol/sdk` ^1 | MCP client for the Gmail connector |

**Dev:** `node:test` (built-in runner), `supertest`, `eslint`, `prettier`.

## Folder layout

```
actiontrack/
├─ bin/actiontrack.js            # CLI entry point (#!/usr/bin/env node)
├─ src/
│  ├─ cli/                       # index.js, ingest.js, list.js, done.js, followup.js, serve.js, format.js
│  ├─ api/
│  │  ├─ app.js                  # createApp({ services, config }) — no listen()
│  │  ├─ routes/                 # items.js, ingest.js, followups.js, health.js
│  │  └─ middleware/             # errors.js, validate.js
│  └─ core/
│     ├─ models.js  parser.js  dates.js  people.js  dedupe.js
│     ├─ store.js  email.js  gmail.js
│     ├─ services/               # ingestService.js, itemService.js, followupService.js
│     ├─ clock.js  config.js  errors.js
├─ tests/
│  ├─ fixtures/notes/            # see T0.3
│  ├─ unit/  api/  e2e/
├─ package.json                  # "bin": { "actiontrack": "bin/actiontrack.js" }
└─ README.md
```

**Rule:** all business logic lives in `src/core`. `src/cli` and `src/api` only read input, call a service, and format the result.

## CLI skeleton

`bin/actiontrack.js` registers these subcommands with `commander`. In this task each one is a stub that prints "not implemented" and exits 1.

```
actiontrack ingest <folder> [--json]
actiontrack list [--owner <name>] [--status open|done|overdue] [--due-before <date>] [--json]
actiontrack done <id>
actiontrack followup <owner> [--to <email>] [--dry-run] [--json]
actiontrack serve [--port <n>]
```

Global flags: `--home <dir>`, `--people <file>`, `--debug`, `--version`, `--help`.

## Configuration (`src/core/config.js`)

Sources are read in this order, later ones winning: defaults → `<home>/config.json` → environment variables → CLI flags. The result is validated with zod.

| Setting | Env var | Flag | Default |
|---------|---------|------|---------|
| Data folder | `ACTIONTRACK_HOME` | `--home` | `~/.actiontrack` |
| People file | `ACTIONTRACK_PEOPLE` | `--people` | `<home>/people.json` |
| API port | `ACTIONTRACK_PORT` | `--port` | `4321` |
| Allowed notes root for the API | `ACTIONTRACK_NOTES_ROOT` | — | not set (API ingest disabled) |
| Fixed "today" (tests only) | `ACTIONTRACK_TODAY` | — | system date |
| Gmail MCP server URL | `GMAIL_MCP_URL` | — | — |
| Gmail MCP token | `GMAIL_MCP_TOKEN` | — | — |
| Gmail draft tool name | `GMAIL_MCP_DRAFT_TOOL` | — | `create_draft` |

## Clock (`src/core/clock.js`)

`clock.today()` returns today as `YYYY-MM-DD` in local time, or `ACTIONTRACK_TODAY` if set. Every "today" in the code comes from here, so tests are predictable.

## Errors and exit codes (`src/core/errors.js`)

All expected errors extend `ActionTrackError` and carry a `code`. The CLI maps the code to an exit code and the API maps it to an HTTP status.

| Error code | Meaning | CLI exit | HTTP |
|------------|---------|----------|------|
| — | Success (including ingest runs that skipped malformed files) | 0 | 2xx |
| `INVALID_INPUT` | Bad flag, filter value, path or body | 1 | 400 |
| `NOT_FOUND` | Unknown item ID or owner | 1 | 404 |
| `AMBIGUOUS_OWNER` | Owner name matches more than one person | 1 | 409 |
| `STORE_ERROR` | Store missing, corrupt, locked or not writable | 2 | 500 |
| `GMAIL_ERROR` | Connector unreachable, unauthorised or refused | 3 | 502 |
| (unexpected) | Bug | 70 | 500 |

The CLI prints errors to stderr as `actiontrack: <message>`, and adds the stack trace with `--debug`.

## npm scripts

```json
{
  "lint": "eslint .",
  "format": "prettier --write .",
  "test": "node --test tests/",
  "test:coverage": "node --test --experimental-test-coverage tests/",
  "start": "node bin/actiontrack.js serve"
}
```

## CI

A GitHub Actions matrix runs `npm ci`, `npm run lint` and `npm test` on `ubuntu-latest`, `windows-latest` and `macos-latest`, with Node 20 and 22.

## Implementation notes

- The project lives at the repository root (next to `notes/`), not in an `actiontrack/` subfolder.
- `date-fns` was dropped: the two date formats needed are a few lines in `email.js`.
- CLI start-up was 2.8 s, mostly module loading. `chrono-node` (English locale only) and the MCP SDK are now loaded on first use, bringing it to about 0.6 s.
- The CLI commands live in one file, `src/cli/index.js`, plus `format.js`; the routes live in `src/api/app.js`.
- ESLint enforces the draft-only rule: `callTool` and `@modelcontextprotocol/sdk` imports are errors outside `src/core/gmail.js`.
- CI also runs the date tests under two time zones.

## Done when

- `npm i -g .` installs an `actiontrack` command on all three operating systems.
- `actiontrack --help` and `actiontrack <command> --help` print usage for all five commands.
- Unit tests for config loading and error-to-exit-code mapping pass in CI on all three operating systems.
