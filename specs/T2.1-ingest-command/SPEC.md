# T2.1 — `ingest` command

| | |
|---|---|
| **Phase** | 2 — Commands |
| **Covers** | FR-1.1 – FR-1.6, EC-5, NFR-2, NFR-3 |
| **Depends on** | [T1.2](../T1.2-persistent-store/SPEC.md) – [T1.6](../T1.6-deduplication/SPEC.md) |
| **Blocks** | T3.1 |
| **Files** | `src/core/services/ingestService.js`, `src/cli/ingest.js`, `src/api/routes/ingest.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Read every `.md` note in a folder, pull out the action items, and save them to the store, skipping bad notes without stopping.

## Service

```js
ingestFolder(folder, { home, peopleFile, now }) → IngestSummary
```

**Pipeline, per file:**

```
read file → parseNote (T1.3) → for each action:
    resolveDue (T1.4) + resolveOwner (T1.5) → parsed item
→ all parsed items → mergeIntoStore (T1.6) inside ONE store.update() (T1.2)
```

**Rules:**

- List the `.md` files directly in the folder (not subfolders). The extension check is case-insensitive (`.MD` counts). Other files are ignored.
- Process files in name order so results are predictable.
- A file that cannot be read (permissions, too large > 5 MB) → add to `skipped` with the reason and continue.
- A note that fails parsing → add to `skipped` with the parser's reason and continue (EC-5).
- The folder does not exist or is not a folder → `INVALID_INPUT`.
- No `.md` files → success, with a warning in the summary.
- Write to the store **once**, at the end. If the store write fails, nothing is saved and the error is reported (`STORE_ERROR`).
- Set `lastIngest = { at: now, folder: <absolute path> }`.

## Summary

```js
{
  folder: "C:\\notes",
  filesProcessed: 6,          // valid notes
  itemsFound: 14,             // action lines across all valid notes
  itemsAdded: 9,
  itemsMerged: 5,
  itemsUnchanged: 0,
  ambiguousOwners: 1,
  unknownOwners: 1,           // owners not in the attendee list (T1.5 rule 6)
  unresolvedDueDates: 1,
  skipped: [ { file: "malformed-no-date.md", reason: "no meeting date" } ],
  warnings: []                // e.g. "no .md files found"
}
```

## CLI

```
actiontrack ingest <folder> [--json]
```

Output:

```
Ingested 6 files from C:\notes
  9 new items, 5 merged duplicates
  1 item with an ambiguous owner, 1 with an unresolved due date
Skipped 2 files:
  malformed-no-date.md     no meeting date
  malformed-empty.md       file is empty
```

- Lines for zero counts are left out.
- `--json` prints the summary object.
- Exit code 0 even when files were skipped. Exit codes for errors follow T0.2.

## HTTP

```
POST /api/ingest
{ "folder": "C:\\notes\\team" }
→ 200 { "summary": { … } }
```

**Path safety:** the API can be asked to read any path, so it is restricted:

- If `ACTIONTRACK_NOTES_ROOT` is not set → `403` "ingest over HTTP is disabled".
- Resolve `folder` with `fs.realpath` (follows symlinks). It must be the root or inside it, otherwise `400`.
- Body validated with zod: `folder` is a non-empty string.

## Tests

**Service** (`tests/unit/ingestService.test.js`), with the T0.3 fixtures:

- The summary matches `expected-ingest.json`.
- Every malformed fixture appears in `skipped` with the right reason; `notes.txt` does not appear at all.
- Running twice: the second run reports 0 added, and the store items are identical.
- A store write failure leaves the store unchanged.

**CLI** (`tests/e2e/ingest.test.js`): output text, `--json`, missing folder → exit 1.

**API** (`tests/api/ingest.test.js`): 403 without a notes root; 400 for a path outside the root, including `..` and a symlink pointing outside; 200 inside the root.

## Done when

All tests pass.
