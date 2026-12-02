# T1.4 — Due-date resolution

| | |
|---|---|
| **Phase** | 1 — Core domain |
| **Covers** | FR-1.4, EC-3 |
| **Depends on** | [T1.3](../T1.3-note-parser/SPEC.md), decision D3 in [T0.1](../T0.1-open-questions/SPEC.md) |
| **Blocks** | T2.1 |
| **Can run in parallel with** | T1.5 |
| **File** | `src/core/dates.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Turn a due-date phrase such as "Friday" or "next week" into a real calendar date, worked out from the **meeting date** (not today).

## API

```js
resolveDue(dueRaw, meetingDate) → { date: "YYYY-MM-DD" | null, raw: string | null, unresolved: boolean }
```

- `dueRaw === null` → `{ date: null, raw: null, unresolved: false }` (no due date, EC-3).
- A phrase that cannot be resolved → `{ date: null, raw: dueRaw, unresolved: true }`. Never guess.

## Rules

Matching is case-insensitive and ignores surrounding whitespace and a trailing full stop. Our own rules are checked first; `chrono-node` is only the fallback for written dates. Weeks run **Monday to Sunday**.

| Phrase | Rule | Meeting Mon 2026-11-23 → |
|--------|------|--------------------------|
| `today`, `EOD`, `end of day` | Meeting date | 2026-11-23 |
| `tomorrow` | Meeting date + 1 day | 2026-11-24 |
| Weekday (`Friday`, `Fri`) | Next occurrence **after** the meeting date; the same weekday as the meeting means +7 days | 2026-11-27 |
| `next <weekday>` | That weekday in the following week | 2026-12-04 |
| `EOW`, `end of week`, `end of the week`, `this week` | Friday of the meeting's week | 2026-11-27 |
| `next week` | Friday of the following week | 2026-12-04 |
| `end of month`, `end of the month`, `EOM` | Last day of the meeting's month | 2026-11-30 |
| ISO `2026-12-05` | As written, if a real date | 2026-12-05 |
| `Dec 5`, `5 December`, `December 5th`, `12/5` | `chrono-node`, see below | 2026-12-05 |
| Anything else (`soon`, `ASAP`, `Q1`, `TBD`) | Unresolved | `null`, `unresolved: true` |

### chrono-node fallback

```js
chrono.en.parseDate(phrase, referenceDate, { forwardDate: true })
```

- `referenceDate` = the meeting date at 12:00 local time (avoids time-zone edge cases).
- `forwardDate: true` so "Jan 10" in a December meeting means next January.
- `chrono.en` reads `12/5` as month/day.
- Only accept the result if chrono parsed the **whole** phrase. A partial match (e.g. "sometime in Dec") → unresolved.
- Output only the date part, formatted with `date-fns` `format(d, "yyyy-MM-dd")`.

## Tests (`tests/unit/dates.test.js`)

Table-driven, one row per case:

- every row of the rules table above;
- meeting on a **Friday** + "by Friday" → the following Friday;
- meeting on a **Sunday** + "EOW" → the Friday before (same week, Monday–Sunday);
- month boundary: meeting 2026-11-30 + "tomorrow" → 2026-12-01;
- year boundary: meeting 2026-12-28 + "Jan 4" → 2027-01-04; + "next week" → 2027-01-08;
- leap year: meeting 2028-02-28 + "tomorrow" → 2028-02-29;
- invalid ISO `2026-02-30` → unresolved;
- `null` input → no due date.

Run the suite with `TZ=America/Los_Angeles` and `TZ=Asia/Kolkata` in CI to show the result does not depend on time zone.

## Done when

All tests pass in both time zones.
