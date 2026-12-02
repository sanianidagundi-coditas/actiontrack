# T1.6 — De-duplication and merge

| | |
|---|---|
| **Phase** | 1 — Core domain |
| **Covers** | EC-1, FR-1.5, FR-3.3, NFR-3 |
| **Depends on** | [T1.1](../T1.1-data-model/SPEC.md), [T1.2](../T1.2-persistent-store/SPEC.md), [T1.5](../T1.5-owner-resolution/SPEC.md), decisions D5 and D6 in [T0.1](../T0.1-open-questions/SPEC.md) |
| **Blocks** | T2.1 |
| **File** | `src/core/dedupe.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

When the same action item appears in several meetings, keep it as **one** item that remembers every meeting it came from. Running ingest again must never create duplicates or undo a "done".

## Task key

`taskKey(task)` normalises task text for matching:

1. Unicode NFKC, then lower case.
2. Replace punctuation with spaces (keep letters, digits and spaces).
3. Collapse whitespace and trim.
4. Remove a leading `please ` or `to `.

| Task | taskKey |
|------|---------|
| `Send the revised quote.` | `send the revised quote` |
| `send  the revised-quote` | `send the revised quote` |
| `Please send the revised quote` | `send the revised quote` |

## When two items are the same

They have the same `owner.key` **and** the same `taskKey` — which means the same ID (T1.1).

Consequences, on purpose:

- The same task for two different owners → two items.
- An ambiguous "Priya" item (`ambiguous:priya`) is separate from a "Priya Shah" item, even if the task is the same. Merging them would be a guess.
- Small wording changes ("send revised quote" vs "send the revised quote") are **not** merged in v1. Fuzzy matching is a possible later improvement.

## API

```js
mergeIntoStore(storeItems, parsedItems, now) → { items, added, merged, unchanged }
// parsedItems: [{ owner, task, taskKey, due, checked, source: { file, meetingDate, line } }]
```

The function is pure: it returns a new `items` array and does not touch the store. T2.1 calls it inside `store.update()`.

## Merge rules

For each parsed item, in order of meeting date (oldest first), then file name, then line:

**New ID** → add the item:

- `status = checked ? "done" : "open"`
- if checked: `doneAt = now`, `doneBy = "note"`
- `sources = [source]`, `createdAt = updatedAt = now`

**Existing ID** → update the stored item:

| Field | Rule |
|-------|------|
| `sources` | Add the source if this `file` + `line` is not already listed. Keep sorted by meeting date. |
| `due` | Use the due date from the source with the **latest** `meetingDate` that has a due phrase (D5). A later source with **no** due phrase does not clear an earlier date. |
| `status` | `open → done` when the note line is checked (D6). `done` **never** goes back to `open` (FR-3.3). |
| `task` | Keep the wording from the latest meeting (for display). |
| `updatedAt` | Change only if one of the fields above actually changed. |

Count the item as `merged` if anything changed, otherwise `unchanged`.

## Idempotency

Ingesting the same folder twice must give a byte-identical `items` array. Only `lastIngest.at` changes (NFR-3). This is why `updatedAt` only changes on a real change, and why parsed items are processed in a fixed order.

## Tests (`tests/unit/dedupe.test.js`)

- The two sales-sync fixtures give one item for "send the revised quote" with two sources and the due date from 11-30.
- A later note with no due phrase keeps the earlier due date.
- An item marked done (by CLI) stays done after re-ingest when the note still shows `- [ ]`.
- A `- [x]` line closes an open item and sets `doneBy: "note"`.
- Same task, different owners → two items.
- Ambiguous "Priya" and "Priya Shah" with the same task → two items.
- Merging the same input twice → the second run reports 0 added, 0 merged, and `items` is deep-equal to the first.

## Implementation notes

- **Articles are removed** from the task key (`the`, `a`, `an`). The real notes repeat "send revised quote to Acme" and "send the revised quote to Acme", and "estimate SSO work" and "estimate the SSO work". A task that is only an article keeps its words.
- **Counts are per action line:** `merged` = lines that matched an existing item (from the store or earlier in the same run) and changed it; `unchanged` = lines that matched and changed nothing. A re-ingest reports every line as unchanged.
- The owner details and task wording come from the most recent meeting, like the due date.

## Done when

All tests pass.
