# actiontrack HTTP API

Start it with `actiontrack serve [--port 4321]`. It listens on `127.0.0.1` only and has no authentication, so do not expose it beyond your machine.

All responses are JSON. Errors look like:

```json
{ "error": { "code": "NOT_FOUND", "message": "No item with id 'ffffffff'" } }
```

| Code | HTTP |
|------|------|
| `INVALID_INPUT` | 400 |
| `FORBIDDEN` | 403 |
| `NOT_FOUND` | 404 |
| `AMBIGUOUS_OWNER` | 409 (with `candidates`) |
| `STORE_ERROR` | 500 |
| `GMAIL_ERROR` | 502 |

## GET /api/health

```bash
curl -s http://127.0.0.1:4321/api/health
```

```json
{ "status": "ok", "version": "0.1.0", "items": 91 }
```

## POST /api/ingest

Body: `{ "folder": "<path>" }`. Disabled (403) unless `ACTIONTRACK_NOTES_ROOT` is set. The folder (after following symlinks) must be the root or inside it, otherwise 400. A relative path is resolved against the root.

```bash
curl -s -X POST http://127.0.0.1:4321/api/ingest -H "content-type: application/json" -d '{"folder":"team"}'
```

```json
{ "summary": { "folder": "…", "filesProcessed": 31, "itemsFound": 106, "itemsAdded": 91, "itemsMerged": 13,
  "itemsUnchanged": 2, "unassigned": 5, "ambiguousOwners": 6, "unknownOwners": 0, "unresolvedDueDates": 1,
  "skipped": [{ "file": "untitled.md", "reason": "no meeting date" }], "warnings": [] } }
```

## GET /api/items

Query: `owner`, `status` (`open` | `done` | `overdue`), `dueBefore` (`YYYY-MM-DD`). Filters combine with AND. Bad values → 400.

```bash
curl -s "http://127.0.0.1:4321/api/items?owner=Sam&status=overdue"
```

```json
{ "items": [ { "id": "96020016", "owner": { "key": "sam okafor", "name": "Sam Okafor", … },
  "task": "run the dry-run migration on staging", "due": { "date": "2026-09-22", … },
  "status": "open", "overdue": true, "sources": [ … ] } ], "count": 6 }
```

## GET /api/items/:id

`id` is the full ID or a unique prefix of at least 4 characters. → `{ "item": … }`, or 400 / 404.

## POST /api/items/:id/done

```bash
curl -s -X POST http://127.0.0.1:4321/api/items/9602/done
```

```json
{ "item": { "id": "96020016", "status": "done", "doneBy": "api", … }, "alreadyDone": false }
```

Repeating it returns `"alreadyDone": true`.

## POST /api/followups

Body: `{ "owner": "Priya Nair", "dryRun": false, "to": null }`.

```bash
curl -s -X POST http://127.0.0.1:4321/api/followups -H "content-type: application/json" \
  -d '{"owner":"Priya Nair","dryRun":true,"to":"priya@example.com"}'
```

- Dry run, or the owner has no open items → `200`, `"created": false`.
- Draft created → `201` with `draftId` and `link`. **Nothing is ever sent.**
- `"owner": "Priya"` when two Priyas exist → `409` with `error.candidates`.
- No email for the owner and no `to` → `400`.
- Connector not configured, unreachable or unauthorised → `502`.
