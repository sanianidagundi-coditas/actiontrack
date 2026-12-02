# T3.3 — Documentation

| | |
|---|---|
| **Phase** | 3 — Quality and release |
| **Covers** | NFR-4 |
| **Depends on** | All Phase 2 tasks |
| **Blocks** | T3.4 |
| **Files** | `README.md`, `docs/api.md` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Give team members everything they need to install, use and configure `actiontrack` without reading the code.

## README.md — sections

1. **What it does** — two or three sentences. State plainly: **actiontrack never sends email; it only creates drafts for you to review.**
2. **Install** — Node 20+; `npm i -g actiontrack` (or `npm i -g .` from a clone).
3. **Quick start** — ingest a folder, list overdue items, mark one done, draft a follow-up.
4. **Writing meeting notes** — the note format with both examples (front matter and plain header lines), the action item pattern `- [ ] <Owner> to <task> by <due>`, and tips (use full names when two people share a first name; write `Name <email>` in attendees).
5. **Due dates** — the table of phrases from T1.4 and what happens with phrases it does not understand.
6. **Commands** — one subsection per command: usage line, every flag, an example with real output, and exit codes.
7. **People file** — the `people.json` format and when you need it.
8. **Gmail setup** — how to get the connector URL and token, the three environment variables, and how to check it with `followup <name> --dry-run` first.
9. **Local API** — `actiontrack serve`, that it listens on 127.0.0.1 only, `ACTIONTRACK_NOTES_ROOT`, and a link to `docs/api.md`.
10. **Configuration** — the settings table from T0.2.
11. **Troubleshooting** — "store is busy", "store is corrupt" (how to restore from a backup), ambiguous owner, Gmail not authorised.

## docs/api.md

For each endpoint: method and path, request body or query with types, example `curl`, example response, and error responses.

```bash
curl -s http://127.0.0.1:4321/api/items?status=overdue
```

## Checks

- Every example output in the docs is copied from a real run against the T0.3 fixtures.
- `actiontrack <command> --help` text matches the README for every flag.
- Someone who has not worked on the project follows the Quick start on a clean machine and it works.

## Done when

Both documents are written and the three checks above are done.
