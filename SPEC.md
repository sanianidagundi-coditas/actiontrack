# actiontrack — Technical Specification (overview)

This is the overview. The detailed spec for each task in [tasks.md](tasks.md) is in its own `SPEC.md` under [specs/](specs/). The requirements are in [requirement.md](requirement.md).

**Stack:** Node.js 20 LTS or later, JavaScript (ES modules), Express 5.

---

## 1. Architecture

`actiontrack` is one Node package with two front ends over a shared core:

```
            ┌──────────────────────┐      ┌──────────────────────────┐
  terminal →│  CLI (commander)     │      │  HTTP API (Express 5)    │← local tools / UI
            │  bin/actiontrack.js  │      │  actiontrack serve       │
            └──────────┬───────────┘      └────────────┬─────────────┘
                       │  calls directly               │
                       ▼                               ▼
            ┌──────────────────────────────────────────────────────┐
            │  Core services (src/core)                            │
            │  ingestService · itemService · followupService        │
            ├──────────────┬──────────────┬───────────┬────────────┤
            │ parser       │ dates        │ people    │ dedupe     │
            ├──────────────┴──────────────┴───────────┴────────────┤
            │ store (JSON file + lock)   │  gmail (MCP client, drafts only) │
            └──────────────────────────────────────────────────────┘
```

- **The CLI is the main interface.** It calls the core services directly and works without the server running.
- **Express offers the same operations as a local REST API** (`actiontrack serve`), bound to `127.0.0.1` only.
- **All business rules live in the core.** The CLI and API only read input, call a service, and format the result.
- **Email is never sent.** The Gmail code can only create drafts (see [T2.5](specs/T2.5-followup-gmail-draft/SPEC.md)).

## 2. Operations

| Operation | Service call | CLI | HTTP | Spec |
|-----------|--------------|-----|------|------|
| Ingest | `ingestService.ingestFolder(folder)` | `actiontrack ingest <folder>` | `POST /api/ingest` | [T2.1](specs/T2.1-ingest-command/SPEC.md) |
| List | `itemService.list(filters)` | `actiontrack list [filters]` | `GET /api/items` | [T2.2](specs/T2.2-list-command/SPEC.md) |
| Get one | `itemService.get(id)` | — | `GET /api/items/:id` | [T2.2](specs/T2.2-list-command/SPEC.md) |
| Mark done | `itemService.markDone(id, by)` | `actiontrack done <id>` | `POST /api/items/:id/done` | [T2.3](specs/T2.3-done-command/SPEC.md) |
| Follow-up | `followupService.create(owner, opts)` | `actiontrack followup <owner>` | `POST /api/followups` | [T2.4](specs/T2.4-followup-email-content/SPEC.md), [T2.5](specs/T2.5-followup-gmail-draft/SPEC.md) |
| Server | — | `actiontrack serve [--port]` | `GET /api/health` | [T0.2](specs/T0.2-project-scaffolding/SPEC.md) |

### Express app (shared by all routes)

- `createApp({ services, config })` builds the app without listening, so tests can use `supertest`.
- `actiontrack serve` listens on `127.0.0.1:<port>` (default 4321).
- Middleware: `express.json({ limit: "100kb" })`, a zod `validate(schema)` middleware, and one error handler that maps error codes to HTTP statuses.
- Error body: `{ "error": { "code": "NOT_FOUND", "message": "No item with id 'zzzz'" } }`.
- `GET /api/health` → `{ "status": "ok", "version": "x.y.z", "items": 42 }`.
- No authentication in v1 because the server only accepts local connections. Add a token before it is ever exposed more widely.

## 3. Shared conventions

These are defined once, in [T0.2](specs/T0.2-project-scaffolding/SPEC.md), and used by every task:

- dependencies and folder layout
- configuration settings and environment variables
- `clock.today()` (every "today" comes from here, so tests are predictable)
- error codes, CLI exit codes and HTTP statuses

The open-question defaults (D1–D6) that several specs rely on are in [T0.1](specs/T0.1-open-questions/SPEC.md).

## 4. Task specs

| Task | Spec | Summary |
|------|------|---------|
| T0.1 | [Open questions](specs/T0.1-open-questions/SPEC.md) | Default decisions D1–D6 and how to confirm them |
| T0.2 | [Project scaffolding](specs/T0.2-project-scaffolding/SPEC.md) | Packages, layout, config, errors, CLI skeleton, CI |
| T0.3 | [Test fixtures](specs/T0.3-test-fixtures/SPEC.md) | Sample notes for every edge case, with expected results |
| T1.1 | [Data model](specs/T1.1-data-model/SPEC.md) | ActionItem and Person shapes, stable IDs, overdue rule |
| T1.2 | [Persistent store](specs/T1.2-persistent-store/SPEC.md) | JSON store with lock, atomic writes and validation |
| T1.3 | [Note parser](specs/T1.3-note-parser/SPEC.md) | Meeting date, attendees and action lines; never crashes |
| T1.4 | [Due-date resolution](specs/T1.4-due-date-resolution/SPEC.md) | Phrase-to-date rules based on the meeting date |
| T1.5 | [Owner resolution](specs/T1.5-owner-resolution/SPEC.md) | Matching owners; same-first-name handling |
| T1.6 | [De-duplication](specs/T1.6-deduplication/SPEC.md) | Merging repeated items; idempotent re-ingest |
| T2.1 | [`ingest`](specs/T2.1-ingest-command/SPEC.md) | Folder ingest, summary, HTTP path safety |
| T2.2 | [`list`](specs/T2.2-list-command/SPEC.md) | Filters, sort order, overdue display |
| T2.3 | [`done`](specs/T2.3-done-command/SPEC.md) | Mark done by ID or prefix |
| T2.4 | [`followup` — email](specs/T2.4-followup-email-content/SPEC.md) | Choosing items and writing the email; dry run |
| T2.5 | [`followup` — Gmail draft](specs/T2.5-followup-gmail-draft/SPEC.md) | MCP client and the draft-only guarantee |
| T3.1 | [End-to-end tests](specs/T3.1-end-to-end-tests/SPEC.md) | Full CLI and API flows mapped to acceptance criteria |
| T3.2 | [Robustness](specs/T3.2-robustness/SPEC.md) | Bad files, large folders, corrupt store, timeouts |
| T3.3 | [Documentation](specs/T3.3-documentation/SPEC.md) | README and API reference |
| T3.4 | [Acceptance sign-off](specs/T3.4-acceptance-signoff/SPEC.md) | Evidence checklist and sign-off |

## 5. Traceability

| Requirement | Task specs |
|-------------|------------|
| FR-1.1 – FR-1.3 | T1.3, T2.1 |
| FR-1.4 | T1.1, T1.4, T1.5 |
| FR-1.5 | T1.2, T1.6 |
| FR-1.6 | T2.1 |
| FR-2.1 – FR-2.4 | T2.2 |
| FR-3.1 – FR-3.3 | T2.3, T1.6 |
| FR-4.1, FR-4.4, FR-4.5 | T2.4 |
| FR-4.2, FR-4.3 | T2.5 |
| EC-1 | T1.6 |
| EC-2, EC-3 | T1.3, T1.4, T1.5, T2.2, T2.4 |
| EC-4 | T1.5, T2.4 |
| EC-5 | T1.3, T2.1 |
| NFR-1 | T2.5 |
| NFR-2 | T1.2, T1.3, T3.2 |
| NFR-3 | T1.6, T2.1 |
| NFR-4 | T0.2, T3.3 |
| NFR-5 | T0.2 |
| NFR-6 | T0.3, T3.1 |
