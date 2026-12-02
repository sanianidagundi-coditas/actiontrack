# T2.3 — `done` command

| | |
|---|---|
| **Phase** | 2 — Commands |
| **Covers** | FR-3.1 – FR-3.3 |
| **Depends on** | [T1.2](../T1.2-persistent-store/SPEC.md); "stays done after re-ingest" relies on [T1.6](../T1.6-deduplication/SPEC.md) |
| **Blocks** | T3.1 |
| **Files** | `src/core/services/itemService.js` (`markDone`), `src/cli/done.js`, `src/api/routes/items.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Mark an action item as done by its ID.

## Service

```js
markDone(idOrPrefix, by /* "cli" | "api" */, now) → { item, alreadyDone: boolean }
```

Runs inside `store.update()`.

## Finding the item

| Input | Result |
|-------|--------|
| A full 8- or 12-character ID that exists | That item |
| A prefix of at least 4 characters matching exactly one item | That item |
| A prefix matching more than one item | `INVALID_INPUT` "'a1b2' matches 2 items: a1b2c3d4, a1b2ff01. Use more characters." |
| Fewer than 4 characters | `INVALID_INPUT` "ID must be at least 4 characters" |
| No match | `NOT_FOUND` "No item with id 'zzzz'" |

Matching is case-insensitive.

## Updating

- If the item is open: set `status = "done"`, `doneAt = now`, `doneBy = by`, `updatedAt = now`.
- If it is already done: change nothing, return `alreadyDone: true`. This is not an error, so repeating the command is safe.

The done status survives later ingests because the merge never moves `done` back to `open` (T1.6).

## CLI

```
actiontrack done <id>
```

```
$ actiontrack done a1b2
Marked a1b2c3d4 as done: Priya Shah — send the revised quote

$ actiontrack done a1b2
a1b2c3d4 is already done (since 2026-12-02): Priya Shah — send the revised quote
```

Both exit 0. Errors use the exit codes in T0.2.

## HTTP

```
POST /api/items/:id/done
→ 200 { "item": ActionItem, "alreadyDone": false }
→ 400 (ambiguous or short prefix) | 404 (not found)
```

## Tests

**Service** (`tests/unit/itemService.done.test.js`):

- Full ID and unique prefix both work.
- Ambiguous prefix, short prefix and unknown ID give the right errors.
- Already done → `alreadyDone: true`, `doneAt` unchanged.
- `doneBy` is recorded.

**End-to-end** (`tests/e2e/done.test.js`): ingest fixtures → `done <id>` → ingest again → `list --status done` still shows the item.

**API**: 200, 400 and 404 cases.

## Done when

All tests pass.
