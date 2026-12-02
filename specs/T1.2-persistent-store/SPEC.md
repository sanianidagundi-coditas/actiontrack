# T1.2 — Persistent store

| | |
|---|---|
| **Phase** | 1 — Core domain |
| **Covers** | FR-1.5, NFR-2 |
| **Depends on** | [T1.1](../T1.1-data-model/SPEC.md), decision D4 in [T0.1](../T0.1-open-questions/SPEC.md) |
| **Blocks** | T1.6, T2.1 – T2.4 |
| **File** | `src/core/store.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Save action items to a local file safely, so that a crash cannot corrupt it and the CLI and API server can use it at the same time.

## File

Path: `<home>/store.json` (home comes from config, default `~/.actiontrack`).

```json
{
  "version": 1,
  "items": [ /* ActionItem, see T1.1 */ ],
  "lastIngest": { "at": "2026-12-02T09:15:00.000Z", "folder": "C:/notes" }
}
```

## API

```js
const store = await openStore({ home });  // creates <home> and an empty store if missing
const data  = await store.read();         // → { version, items, lastIngest }
const out   = await store.update(async (data) => {
  // change data in place, or return a new object
  return result;                          // update() returns this to the caller
});
```

`update()` does, in order: take the lock → read → run the callback → validate → write atomically → release the lock. If the callback throws, nothing is written and the lock is released.

## Rules

- **First run:** if `<home>` or `store.json` does not exist, create them with `{ "version": 1, "items": [], "lastIngest": null }`.
- **Locking:** `proper-lockfile` on `store.json`, 5 retries 100 ms apart, stale after 10 s. If the lock cannot be taken → `STORE_ERROR` "store is busy; try again".
- **Atomic write:** write `store.json.tmp`, flush it (`filehandle.sync()`), then `fs.rename` it over `store.json`. Use 2-space JSON indentation and a trailing newline so the file is easy to read and diff.
- **Validation:** validate with the zod schema from T1.1 on every read and before every write.
  - On read failure → `STORE_ERROR` with the path and the first problem, e.g. `store.json is corrupt: items[3].status must be "open" or "done"`. Never overwrite a file that failed validation.
  - Invalid JSON → the same error, with the parse message.
- **Version:** if `version` is higher than this release supports → `STORE_ERROR` "store was written by a newer version of actiontrack". Lower versions are upgraded by a `migrations` table (empty in v1).
- **Read-only commands** (`list`) use `read()` with no lock.

## Tests (`tests/unit/store.test.js`)

Each test uses a temporary home folder (`tests/helpers/tempHome.js`).

- First open creates the folder and an empty store.
- Write then read returns the same data.
- A throwing callback leaves the file unchanged.
- A corrupt file (bad JSON, bad schema) gives `STORE_ERROR` and is not overwritten.
- A leftover `store.json.tmp` from a crash does not break the next run.
- Two `update()` calls started at the same time both apply; neither change is lost.
- A stale lock (older than 10 s) is taken over.

## Done when

All tests above pass on Windows, macOS and Linux.
