# T2.2 — `list` command

| | |
|---|---|
| **Phase** | 2 — Commands |
| **Covers** | FR-2.1 – FR-2.4, EC-2 – EC-4 |
| **Depends on** | [T1.2](../T1.2-persistent-store/SPEC.md) |
| **Blocks** | T3.1 |
| **Files** | `src/core/services/itemService.js` (`list`, `get`), `src/cli/list.js`, `src/cli/format.js`, `src/api/routes/items.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Show the tracked action items, with filters, and make overdue items stand out.

## Service

```js
list({ owner, status, dueBefore }, today) → ItemView[]
get(id) → ItemView
// ItemView = ActionItem + { overdue: boolean }
```

`today` comes from `clock.today()` (T0.2). `overdue` is worked out with `isOverdue` (T1.1).

## Filters

Filters are combined with AND.

| Filter | CLI | Query | Rule |
|--------|-----|-------|------|
| Owner | `--owner <name>` | `owner` | Case-insensitive match against full name, first name, email, or `unassigned`. A first name matches **every** person with that first name, and ambiguous items with that first name. |
| Status | `--status open\|done\|overdue` | `status` | `open` = status open (includes overdue). `done` = status done. `overdue` = open and due before today. |
| Due before | `--due-before <YYYY-MM-DD>` | `dueBefore` | `due.date < value`. Items with no due date are excluded. |

Invalid values → `INVALID_INPUT` naming the allowed values, e.g. `--status must be one of open, done, overdue`.

## Sort order

1. Overdue items first
2. Then by due date, earliest first; no due date last
3. Then owner name, then ID

## CLI

```
actiontrack list [--owner <name>] [--status open|done|overdue] [--due-before <date>] [--json]
```

Table output (with `cli-table3`):

```
ID        OWNER          TASK                          DUE          STATUS    SOURCE
a1b2c3d4  Priya Shah     send the revised quote        2026-11-27   OVERDUE   2026-11-30-sales-sync.md (+1)
9f8e7d6c  Priya (?)      review the mockups            2026-12-04   open      2026-12-01-design-review.md
5e4d3c2b  unassigned     update the pricing page       —            open      2026-11-23-sales-sync.md
7c6b5a49  Arjun Mehta    chase the vendor              ? "ASAP"     open      2026-12-01-standup.md

4 items (1 overdue)
```

| Situation | Display |
|-----------|---------|
| Overdue | Whole row in red **and** the word `OVERDUE`, so it stands out without colour |
| No due date | `—` |
| Unresolved due date | `? "<raw>"` |
| Ambiguous owner | `<First name> (?)` |
| Unassigned | `unassigned` |
| Several sources | latest source file + `(+N)` |
| No matching items | `No items match.` (exit 0) |

- Colour is turned off when `NO_COLOR` is set or output is not a terminal (`picocolors` handles this).
- Long task text is cut to fit the terminal width with `…`.
- `--json` prints `ItemView[]`.

## HTTP

```
GET /api/items?owner=priya&status=overdue&dueBefore=2026-12-10
→ 200 { "items": [ItemView], "count": 1 }

GET /api/items/:id
→ 200 { "item": ItemView } | 404
```

Query parameters are validated with zod; bad values → `400`.

## Tests

**Service** (`tests/unit/itemService.list.test.js`), with today fixed at 2026-12-02:

- Each filter on its own, and owner + status + dueBefore together.
- `--owner priya` returns Priya Shah's, Priya Rao's and the ambiguous Priya items.
- `--owner unassigned` returns only unassigned items.
- Overdue: due yesterday → overdue; due today → not overdue; done → never overdue; no date → never overdue.
- `--due-before` excludes items with no due date.
- Sort order as listed above.

**CLI** (`tests/e2e/list.test.js`): snapshot of the table with `NO_COLOR=1`; `OVERDUE` present; `--json`; bad `--status` → exit 1.

**API** (`tests/api/items.test.js`): filters, 400 for bad values, 404 for an unknown ID.

## Done when

All tests pass.
