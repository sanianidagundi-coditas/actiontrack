# T1.3 — Note parser

| | |
|---|---|
| **Phase** | 1 — Core domain |
| **Covers** | FR-1.1 – FR-1.3, EC-2, EC-5 |
| **Depends on** | [T1.1](../T1.1-data-model/SPEC.md), [T0.3](../T0.3-test-fixtures/SPEC.md), decisions D1 and D6 in [T0.1](../T0.1-open-questions/SPEC.md) |
| **Blocks** | T1.4, T1.5, T2.1 |
| **File** | `src/core/parser.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Turn the text of one meeting note into its date, attendees and raw action items, or into a clear reason why the note was skipped. The parser never crashes.

## API

```js
parseNote(fileName, text) → { ok: true, note } | { ok: false, reason }

// note = {
//   file: "2026-11-23-sales-sync.md",
//   meetingDate: "2026-11-23",
//   attendees: ["Priya Shah <priya.shah@example.com>", "Arjun Mehta"],
//   actions: [RawAction]
// }
// RawAction = { line, checked, ownerRaw, task, dueRaw }
```

The parser is a pure function: it does not read files. The caller (T2.1) reads the file and passes the text in.

## Steps

1. **Clean up:** remove a leading BOM; turn CRLF into LF.
2. **Text check:**
   - empty after trimming → `reason: "file is empty"`
   - contains a NUL byte → `reason: "file is not text"`
3. **Front matter:** run `gray-matter`. A YAML error → `reason: "invalid front matter: <message>"`.
4. **Meeting date:**
   - front-matter `date` (gray-matter may return a `Date` object; convert it to `YYYY-MM-DD` using UTC parts);
   - otherwise the first body line matching `/^\s*\*{0,2}date\*{0,2}\s*:\s*(.+)$/im` (also matches `**Date:**`).
   - Missing → `reason: "no meeting date"`.
   - Not a real calendar date → `reason: "meeting date '<value>' is not a valid date"`.
5. **Attendees:**
   - front-matter `attendees` as a list or a comma-separated string;
   - otherwise an `Attendees:` line, split on commas.
   - Trim each entry and drop empty ones. Missing attendees is **allowed** (owners then cannot be matched to emails).
6. **Action lines:** every body line matching

   ```
   /^\s*[-*]\s+\[( |x|X)\]\s+(.+?)\s*$/
   ```

   Group 1 → `checked` (`x` or `X` is true). Group 2 → the item text. `line` is the 1-based line number in the **original** file, including front matter.
7. **Splitting the item text** — see below.
8. A note with a valid structure and **no action lines** is valid, with `actions: []`.

Any unexpected exception is caught and returned as `{ ok: false, reason: "could not parse: <message>" }`.

## Splitting the item text

**Owner:** if the text matches `/^(.+?)\s+(?:to|will|should)\s+(.+)$/i` **and** the part before is either 1–3 words that each start with a capital letter, or an `@handle`:

- that part → `ownerRaw`
- the rest → task text

Otherwise `ownerRaw = null` and the whole text is the task.

**Due phrase:** the last match of `/\s+(?:by|before|due|on)\s+(.+?)\.?$/i` at the **end** of the task text is cut off; the captured phrase is `dueRaw`. No match → `dueRaw = null`.

Finally trim the task and remove a trailing full stop.

| Item text | ownerRaw | task | dueRaw |
|-----------|----------|------|--------|
| `Priya Shah to send the revised quote by Friday` | `Priya Shah` | `send the revised quote` | `Friday` |
| `Arjun will book the follow-up call by next week.` | `Arjun` | `book the follow-up call` | `next week` |
| `@arjun to chase the vendor ASAP` | `@arjun` | `chase the vendor ASAP` | `null` |
| `Update the pricing page` | `null` | `Update the pricing page` | `null` |
| `Clean up the shared drive by EOW` | `null` | `Clean up the shared drive` | `EOW` |
| `Make sure to invite Legal` | `null` | `Make sure to invite Legal` | `null` |

The last row is not given an owner because "Make sure" is not a capitalised name.

"ASAP" is not cut off as a due phrase because it is not preceded by by/before/due/on. Handling vague phrases like this is T1.4's job when they do appear after "by".

## Tests (`tests/unit/parser.test.js`)

- Every valid fixture matches its `.expected.json`.
- Each malformed fixture returns `ok: false` with the expected reason.
- Front matter and plain header lines both work; front matter wins when both are present.
- `**Date:** 2026-12-01` is recognised.
- CRLF files and files with a BOM give the same result as LF files.
- Table-driven test of every row in the splitting table above.
- `parseNote` never throws, checked by feeding it random strings (100 iterations).

## Implementation notes

Changes made for the real notes:

- **Skipped regions:** lines inside ``` / ~~~ code fences and `<!-- -->` comments (including multi-line) are not read. `>` quotes never match the action pattern.
- **Bullets:** `-`, `*` and `+`, indented (nested) items, and `[X]`.
- **Title:** front-matter `title`, else the first `# ` heading with any `Meeting:` prefix removed.
- **Meeting date:** ISO, or a written date with a year (`9 September 2026`, `Monday, 14 September 2026`).
- **Owner forms:** `@anita: task`; `Priya N.` (an initial counts as a name word); `Anita & Rahul to …` gives **one action per owner**; `(with Priya)` is dropped; scripts without capital letters (e.g. Devanagari) are accepted.
- **Due phrase:** the **last** `by|due|before|on` wins, so "cut costs by 10% — proposal by 2026-10-09" gives due 2026-10-09. `by` and `due` always cut; `on` and `before` only cut when the phrase resolves to a real date. Trailing dashes are removed from the task.

## Done when

All tests above pass.
