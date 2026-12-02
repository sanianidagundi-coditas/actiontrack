# T1.1 — Data model

| | |
|---|---|
| **Phase** | 1 — Core domain |
| **Covers** | FR-1.4 |
| **Depends on** | [T0.2](../T0.2-project-scaffolding/SPEC.md) |
| **Blocks** | T1.2, T1.3, T1.5, T1.6 |
| **File** | `src/core/models.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Define the shapes of action items and people, the stable ID scheme, and how "overdue" is worked out.

## ActionItem

```js
{
  id: "a1b2c3d4",                  // stable ID, see below
  owner: {
    key: "priya.shah@example.com", // person key, "unassigned", or "ambiguous:<firstname>"
    name: "Priya Shah",            // display name; null when unassigned
    email: "priya.shah@example.com", // null if unknown
    raw: "Priya Shah",             // owner text exactly as written in the note
    ambiguous: false,
    candidates: []                 // person keys when ambiguous
  },
  task: "send the revised quote",
  taskKey: "send the revised quote", // normalised form used for matching (T1.6)
  due: {
    date: "2026-11-27",            // YYYY-MM-DD, or null
    raw: "Friday",                 // phrase as written, or null
    unresolved: false              // true when raw exists but could not be resolved
  },
  status: "open",                  // "open" | "done"
  doneAt: null,                    // ISO timestamp when marked done
  doneBy: null,                    // "note" | "cli" | "api"
  sources: [                       // every meeting the item appeared in
    { file: "2026-11-23-sales-sync.md", meetingDate: "2026-11-23", line: 14 }
  ],
  createdAt: "2026-12-02T09:15:00.000Z",
  updatedAt: "2026-12-02T09:15:00.000Z"
}
```

## Person

```js
{
  key: "priya.shah@example.com",
  fullName: "Priya Shah",
  firstName: "priya",              // lower case, for matching
  email: "priya.shah@example.com", // or null
  aliases: []                      // from people.json, lower case
}
```

## Keys and IDs

- **Person key:** the email in lower case when known; otherwise the full name in lower case with single spaces.
- **Item ID:** the first 8 hex characters of `sha256(owner.key + "\n" + taskKey)`, using `node:crypto`.
  - The same owner and task always give the same ID, across runs and machines.
  - If a new ID is already used by a **different** item (different owner key or task key), extend it to 12 characters.

```js
export function itemId(ownerKey, taskKey, length = 8) { … }
export function personKey({ fullName, email }) { … }
```

## Overdue

`overdue` is **never stored**. It is worked out when items are read:

```js
export function isOverdue(item, today) {
  return item.status === "open" && item.due.date !== null && item.due.date < today;
}
```

Dates are `YYYY-MM-DD` strings, so plain string comparison is correct.

## Validation

Export a zod schema for `ActionItem` and `Person`. The store (T1.2) uses it on every read and write.

## Tests (`tests/unit/models.test.js`)

- `itemId` returns the same value for the same input on repeated calls.
- `itemId` differs when only the owner or only the task differs.
- `personKey` prefers the email and lower-cases it; without an email it uses the normalised full name.
- `isOverdue`: open + past due → true; open + due today → false; done + past due → false; no due date → false.
- The zod schema accepts the example above and rejects a bad `status` or a badly formed `due.date`.

## Implementation notes

- **Person key is always the normalised full name**, not the email. The real notes have no emails; if the key switched to the email once `people.json` was added, every item ID would change and re-ingest would create duplicates.
- `due.fromMeeting` (optional) records which meeting set the due date, so "latest meeting wins" (D5) still holds when older notes are ingested after newer ones.
- `sources[].meetingTitle` (optional) is stored for the follow-up email.

## Done when

The models, helpers and schema are exported and all the tests above pass.
