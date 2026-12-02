# T0.1 — Resolve open questions

| | |
|---|---|
| **Phase** | 0 — Decisions and setup |
| **Covers** | requirement.md §8 |
| **Depends on** | — |
| **Blocks** | T0.2, T0.3, T1.3, T1.4, T1.5, T1.6, T2.4 |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Get a written answer to each open question in requirement.md §8, so the later tasks are built on agreed rules rather than guesses.

## Decisions to confirm

Each question has a default, used by the other specs so work can start now. Confirming a default needs no change. Changing one only affects the specs listed in the last column.

| # | Question | Default decision | Affects |
|---|----------|------------------|---------|
| D1 | What format do the meeting date and attendees use? | Accept **both** YAML front matter (`date:`, `attendees:`) and plain header lines (`Date: 2026-11-30`, `Attendees: …`). Front matter wins if both exist. | T0.3, T1.3 |
| D2 | Where do owners' email addresses come from? | From the attendee entry when written as `Name <email>`. Otherwise from an optional `people.json`. Otherwise `followup` requires `--to`. | T1.5, T2.4 |
| D3 | Which due-date phrases must be understood? | Weekday names, `today`, `tomorrow`, `EOD`, `EOW`, `next week`, `end of month`, ISO dates, and common written dates (`Dec 5`, `5 December`). Anything else is stored as unresolved. | T1.4 |
| D4 | How and where are items stored? | One JSON file, `~/.actiontrack/store.json` (location can be changed). No native modules, so it installs cleanly on Windows. | T0.2, T1.2 |
| D5 | A repeated item has different due dates in different meetings. Which wins? | The due date from the **most recent meeting**. | T1.6 |
| D6 | Is a `- [x]` line in a note ingested as `done`? | Yes. An item already `done` in the store is never reopened by ingest. | T1.3, T1.6 |

## Steps

1. Collect 3–5 real meeting notes from the team (remove anything sensitive). Use them to confirm or correct D1 and D3.
2. Review D1–D6 with the product owner.
3. Record the answers in requirement.md §8, and update the "Default decision" column above.
4. If any decision changes, update the specs in the "Affects" column.

## Done when

- Every question D1–D6 has a recorded answer.
- The sample notes have been added to `tests/fixtures/notes/` (see [T0.3](../T0.3-test-fixtures/SPEC.md)).

## Implementation notes (checked against the real `notes/` folder)

The defaults were implemented. The team's 36 real notes showed these differences, which the code now handles:

| # | What the real notes showed | What the code does |
|---|----------------------------|--------------------|
| D1 | Mostly plain `# Meeting: <title>` / `Date:` / `Attendees:` headers; two use front matter. Dates also appear as `9 September 2026` and `Monday, 14 September 2026`; one is `sometime last week`. | Written dates with an explicit year are accepted; vague dates make the note malformed. |
| D2 | **No note contains an email address.** | Emails come from `people.json` or `--to`. `--dry-run` works without an email. Person keys are full names, so adding emails later does not change item IDs. |
| D3 | Also: `Wed`, `Mon`, `10 Sep`, `Wed 16 Sep`, `end of next week`, `EOD tomorrow`, `Oct 3rd`, `on 2026-10-14`, `mid-October`. | All resolved except `mid-October` (unresolved, never guessed). |
| — | Owners written as `Priya N.`, `@anita:`, `Anita & Rahul`, `Lena (with Priya)`, `Everyone`, `TBD`, `Team`, `Someone`. | See [T1.3](../T1.3-note-parser/SPEC.md) and [T1.5](../T1.5-owner-resolution/SPEC.md) notes. |
| — | Decoy checkboxes in a code fence, a `>` quote and an HTML comment. | Ignored. |
| — | A table row and an `ACTION:` line in the Q4 offsite note. | **Not read** (requirement says checkbox lines). Open question for the product owner. |

Still to confirm with the product owner: D5, D6, and whether table rows / `ACTION:` lines should count.
