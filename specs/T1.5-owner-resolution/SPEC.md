# T1.5 — Owner resolution

| | |
|---|---|
| **Phase** | 1 — Core domain |
| **Covers** | EC-2, EC-4 |
| **Depends on** | [T1.3](../T1.3-note-parser/SPEC.md), decision D2 in [T0.1](../T0.1-open-questions/SPEC.md) |
| **Blocks** | T1.6, T2.4 |
| **Can run in parallel with** | T1.4 |
| **File** | `src/core/people.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Match the owner text on an action line ("Priya", "Arjun Mehta", "@arjun") to a real person, using the meeting's attendee list and an optional `people.json`. Never guess when two people share a first name.

## API

```js
loadPeopleFile(path) → Person[]                       // [] if the file does not exist
buildDirectory(attendees, peopleFromFile) → Directory  // per meeting
resolveOwner(ownerRaw, directory) → Owner              // Owner shape from T1.1
```

## Building the directory

1. Parse each attendee string:
   - `Full Name <email>` → name and email
   - `Full Name` → name only
   - `email@domain` only → email; the name is the part before `@`
2. Add the people from `people.json`:

   ```json
   [
     { "fullName": "Priya Shah", "email": "priya.shah@example.com", "aliases": ["ps", "@priya.s"] },
     { "fullName": "Arjun Mehta", "email": "arjun@example.com" }
   ]
   ```

   If a `people.json` entry has the same full name as an attendee, fill in the attendee's missing email and aliases rather than adding a second person.
3. The directory keeps track of which people came from **this meeting's attendee list**. Only those are used for first-name matching.

An invalid `people.json` → `INVALID_INPUT` with the path and the problem (not a silent skip).

## Matching rules

Applied in order; the first rule that matches wins. All comparisons are case-insensitive with whitespace collapsed.

| # | Condition | Result |
|---|-----------|--------|
| 1 | `ownerRaw` is `null` | `{ key: "unassigned", name: null, email: null, ambiguous: false }` (EC-2) |
| 2 | Matches a person's email, or an `@handle` alias | That person |
| 3 | Matches a person's full name | That person |
| 4 | Matches an alias in `people.json` | That person |
| 5a | Matches the first name of **exactly one** attendee of this meeting | That person |
| 5b | Matches the first name of **more than one** attendee | `{ key: "ambiguous:<firstname>", name: "<First name>", ambiguous: true, candidates: [keys] }` (EC-4) |
| 6 | No match | A new person from the raw text, no email; key = normalised name |

Notes:

- For rule 2, `@arjun` is compared to aliases and to the part of each email before `@`.
- Rule 5 uses only **this meeting's** attendees. The same "Priya" can resolve to Priya Shah in one meeting and be ambiguous in another.
- Rule 6 is logged in the ingest summary as "owner not in attendee list" so the user can fix the note or add the person to `people.json`.

## Examples

Attendees: `Priya Shah <priya.shah@example.com>`, `Priya Rao <priya.rao@example.com>`, `Arjun Mehta <arjun@example.com>`

| ownerRaw | Result |
|----------|--------|
| `null` | unassigned |
| `Priya Shah` | priya.shah@example.com |
| `priya rao` | priya.rao@example.com |
| `Arjun` | arjun@example.com |
| `@arjun` | arjun@example.com |
| `Priya` | ambiguous:priya, candidates [priya.shah@…, priya.rao@…] |
| `Meera` | new person "Meera", key `meera`, no email |

## Tests (`tests/unit/people.test.js`)

- Every row of the examples table.
- Attendee formats: name with email, name only, email only.
- `people.json` fills in a missing email and does not create a duplicate person.
- The same "Priya" resolves differently in a meeting where only one Priya attended.
- An invalid `people.json` gives `INVALID_INPUT`.

## Implementation notes

Added for the real notes:

- **Placeholder owners** — `Everyone`, `Team`, `TBD`, `Someone`, `All`, `Owner` and similar → unassigned (raw text kept).
- **`First L.`** — `Priya N.` matches the attendee whose first name is Priya and last name starts with N.
- **Fallback directory** — when nobody in the meeting matches (for example a note with no attendee list), the owner is matched against everyone seen in the same ingest plus `people.json`, with the same "one match = person, several = ambiguous" rule. So "Rahul" in an attendee-less standup is ambiguous, because two Rahuls exist.
- `@handle` falls back to first-name matching (`@anita` → Anita Desai) when no alias or email matches.

## Done when

All tests pass, and the design-review fixture produces one ambiguous item and one item owned by Priya Rao.
