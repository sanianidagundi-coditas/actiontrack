# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

`actiontrack` is a Node.js (>=20, ES modules, plain JavaScript) tool. It reads Markdown meeting notes, tracks the action items in them, and creates Gmail **drafts** to follow up with owners. It never sends email.

## Commands

```powershell
npm install
npm test                                                   # node:test, all tests/**/*.test.js
node --test tests/unit/parser.test.js                      # one test file
node --test --test-name-pattern="ambiguous" tests/unit/people.test.js   # tests matching a name
npm run test:coverage
npm run lint                                               # eslint
npm run format                                             # prettier --write
npm start                                                  # = actiontrack serve (HTTP API on 127.0.0.1:4321)

# Run the CLI against the fixtures without touching ~/.actiontrack
node bin/actiontrack.js --home ./tmp-home --people tests/fixtures/people.json ingest tests/fixtures/notes
node bin/actiontrack.js --home ./tmp-home list --status overdue
node bin/actiontrack.js --home ./tmp-home done <id-or-4+-char-prefix>
node bin/actiontrack.js --home ./tmp-home --people tests/fixtures/people.json followup "Priya Shah" --dry-run
```

Set `ACTIONTRACK_TODAY=YYYY-MM-DD` to fix "today" (used for overdue logic). Tests rely on it.

## Architecture

There are two front ends over one shared core. The CLI is [src/cli/index.js](src/cli/index.js) (commander, entry [bin/actiontrack.js](bin/actiontrack.js)). The HTTP API is [src/api/app.js](src/api/app.js) (Express 5). **All business rules live in `src/core/services/`**: `ingestService`, `itemService` and `followupService`. CLI commands and API routes only parse input, call a service and format the output. Add new behaviour to a service, then wire it into both front ends.

The ingest pipeline (`ingestService.ingestFolder`) runs in this order: read `.md` files → `parser.parseNote` → `people.resolveOwner` → `dates.resolveDue` → `dedupe.mergeIntoStore` → **one** `store.update()`.
- The parser returns `{ok:false, reason}` for a bad note and never throws. Ingest records the file as skipped and carries on.
- Due dates are resolved relative to the **meeting date**, never today. A phrase it can't resolve is stored as `unresolved` instead of being guessed.
- When resolving owners, the attendees of that note are checked first. After that come `people.json` and everyone seen across this ingest. If a first name matches several people, the owner is marked `ambiguous` with `candidates`.

Key invariants (spread across several files):
- **Stable IDs:** `models.itemId` = sha256(ownerKey + "\n" + normalised taskKey), first 8 hex chars. The owner key is the normalised *full name*, not the email, so adding emails later doesn't change IDs. Re-ingest must be idempotent.
- **Status:** `done` is never set back to `open` by ingest. A `- [x]` line in a note ingests as done. When an item's due date differs between meetings, the most recent meeting wins.
- **Overdue is never stored.** `models.isOverdue(item, today)` computes it at read time. "Today" always comes from `clock.today(env)`, never `new Date()`.
- **Store** ([src/core/store.js](src/core/store.js)): one JSON file at `<home>/store.json`. Every write goes through `store.update(fn)`, which locks the file (proper-lockfile), reads it, mutates it, validates it with zod and then writes it atomically (temp file + rename). Schema changes need a `STORE_VERSION` bump plus an entry in `migrations`.
- **Draft-only Gmail** ([src/core/gmail.js](src/core/gmail.js)): the raw MCP client never leaves this module. Its only export returns `{createDraft, close}`. Tool names matching `/send/i` are refused, and `callAllowed()` is the only path to `callTool`. Keep it that way, because tests assert that send is never called. Tests inject `transportFactory` / `gmailClientFactory`.
- **Errors:** throw `ActionTrackError` (via `invalidInput`, `notFound`, `storeError`, `gmailError` in [src/core/errors.js](src/core/errors.js)). The CLI maps `code` to an exit code (1/2/3, or 70 for unexpected errors) and the API maps it to an HTTP status.
- **Config** ([src/core/config.js](src/core/config.js)) is resolved in this order: defaults → `<home>/config.json` → env (`ACTIONTRACK_HOME`, `ACTIONTRACK_PEOPLE`, `ACTIONTRACK_PORT`, `ACTIONTRACK_NOTES_ROOT`, `GMAIL_MCP_URL`, `GMAIL_MCP_TOKEN`, `GMAIL_MCP_DRAFT_TOOL`) → CLI flags. The Gmail token is only read from env.
- **API:** `createApp()` never listens (tests use supertest). The server binds to 127.0.0.1 only and has no auth. `POST /api/ingest` is disabled unless `ACTIONTRACK_NOTES_ROOT` is set, and the folder must resolve (after realpath) inside that root.

## Note format

Front matter (`date:`, `title:`, `attendees:` as `Name <email>`) or plain `Date:` / `Attendees:` header lines. Front matter wins if both are present. Action lines are written as `- [ ] <Owner> to <task> [by <due>]`. See [tests/fixtures/notes/](tests/fixtures/notes/), which also has the malformed cases.

## Specs

Requirements: [requirement.md](requirement.md). Task list: [tasks.md](tasks.md). Architecture overview: [SPEC.md](SPEC.md). Per-task detail: `specs/T*/SPEC.md`. Source comments cite the spec they implement (e.g. "spec T1.2"). Read the matching spec before you change behaviour. The defaults D1–D6 in [specs/T0.1-open-questions/SPEC.md](specs/T0.1-open-questions/SPEC.md) hold the agreed rules for note format, emails, date phrases, storage, conflicting due dates and `[x]` handling.
