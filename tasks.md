# actiontrack — Tasks

Implementation tasks derived from [requirement.md](requirement.md). Each task lists the requirements it covers (FR / EC / NFR IDs), what it depends on, and when it counts as done.

**Status key:** `[ ]` to do · `[~]` in progress · `[x]` done

## Current status (2026-12-02)

| Task | Status | Notes |
|------|--------|-------|
| T0.1 | `[~]` | Defaults implemented and checked against the real `notes/`; product owner still to confirm (see [T0.1 notes](specs/T0.1-open-questions/SPEC.md)) |
| T0.2 | `[x]` | CI workflow written; not yet run on GitHub |
| T0.3 | `[x]` | `tests/fixtures/` |
| T1.1 – T1.6 | `[x]` | See implementation notes in each spec |
| T2.1 – T2.4 | `[x]` | CLI and HTTP API |
| T2.5 | `[~]` | Done and tested against a fake MCP server over HTTP; **manual check with the real Gmail connector still needed** |
| T3.1 | `[x]` | `tests/e2e/`, `tests/api/`; also a regression test over the real `notes/` |
| T3.2 | `[~]` | R1–R14 automated except R1 (permissions) and R14 timeout via CLI; R15 is manual |
| T3.3 | `[x]` | [README.md](README.md), [docs/api.md](docs/api.md) |
| T3.4 | `[ ]` | Needs the manual Gmail check, CI on 3 OSes, and sign-off |

145 tests pass locally (Windows, Node 22); `src/core` line coverage is above 90%.

---

## Phase 0 — Decisions and setup

### T0.1 Resolve open questions
- [ ] Get answers to the open questions in requirement.md §8:
  - format of the date and attendees lines (collect 3–5 real sample notes)
  - where owners' email addresses come from
  - which due-date phrases must be supported
  - storage format and location
  - which due date wins when a repeated item has conflicting dates
  - whether `- [x]` lines are ingested as `done`
- **Covers:** §8
- **Done when:** every question has a written answer, recorded in requirement.md.

### T0.2 Project scaffolding
- [ ] Choose language and CLI framework.
- [ ] Create the project layout: `cli`, `parser`, `dates`, `store`, `dedupe`, `people`, `followup`, `tests/fixtures`.
- [ ] Register the `actiontrack` entry point with four subcommands (stubs) and `--help` on each.
- [ ] Set up the test runner, linter and a CI job that runs on Windows, macOS and Linux.
- **Covers:** NFR-4, NFR-5, NFR-6
- **Depends on:** T0.1 (storage decision)
- **Done when:** `actiontrack --help` and `actiontrack <cmd> --help` work on all three OSes in CI.

### T0.3 Test fixtures
- [ ] Create sample notes in `tests/fixtures/` covering:
  - a valid note with several action items
  - the same item repeated across two or three notes
  - an item with no owner, and an item with no due date
  - two attendees with the same first name (e.g. Priya Shah, Priya Rao)
  - malformed notes: missing date, empty file, binary / unreadable file, broken front matter
  - a `- [x]` completed item
  - relative due dates ("by Friday", "next week", "EOD") and explicit dates
- **Covers:** NFR-6, EC-1 – EC-5
- **Depends on:** T0.1
- **Done when:** fixtures are committed and referenced by the tests below.

---

## Phase 1 — Core domain

### T1.1 Data model
- [ ] Define the `ActionItem` model: `id`, `owner` (resolved person or `unassigned`), `owner_raw`, `ambiguous` flag, `task`, `due_date` (nullable), `status` (`open` / `done`), `source_files` (list), `first_seen`, `last_seen`.
- [ ] Define the `Person` model: full name, first name, email (nullable).
- [ ] Define the stable ID scheme (e.g. short hash of normalised owner + task) so IDs stay the same across re-ingests.
- **Covers:** FR-1.4
- **Done when:** models exist with unit tests for ID stability.

### T1.2 Persistent store
- [ ] Implement load / save of items to the chosen store (JSON or SQLite).
- [ ] Create the store on first run; handle a missing or corrupt store with a clear error.
- [ ] Write atomically (temp file + rename) so a crash cannot corrupt the store.
- **Covers:** FR-1.5, NFR-2
- **Depends on:** T1.1
- **Done when:** round-trip tests pass; corrupt-store test shows a clear error.

### T1.3 Note parser
- [ ] Read a `.md` file and extract the meeting date, attendees and action item lines.
- [ ] Parse each action line into owner text, task text and due-date phrase, using the `<Owner> to <task> [by <due>]` pattern.
- [ ] Recognise `- [ ]` as open and `- [x]` as done (per T0.1).
- [ ] Return a typed error (not an exception that escapes) for malformed notes, with a human-readable reason.
- **Covers:** FR-1.1 – FR-1.3, EC-2, EC-5
- **Depends on:** T1.1, T0.3
- **Done when:** parser tests pass for every fixture, including each malformed case.

### T1.4 Due-date resolution
- [ ] Convert due-date phrases to `YYYY-MM-DD`, relative to the meeting date (not today).
- [ ] Support the phrases agreed in T0.1: weekday names, "tomorrow", "next week", "EOD", "EOW", and explicit dates.
- [ ] Return "no due date" when there is no phrase; flag phrases that cannot be resolved instead of guessing.
- **Covers:** FR-1.4, EC-3
- **Done when:** table-driven tests pass, including edge cases (meeting on Friday + "by Friday", month and year boundaries).

### T1.5 Owner resolution
- [ ] Match the owner text to the meeting's attendee list.
- [ ] Use full name or email to tell apart people who share a first name.
- [ ] Mark the item `ambiguous` when the first name matches more than one attendee and nothing else decides it.
- [ ] Set owner to `unassigned` when the line has no owner.
- **Covers:** EC-2, EC-4
- **Depends on:** T1.3
- **Done when:** tests pass for the same-first-name and no-owner fixtures.

### T1.6 De-duplication and merge
- [ ] Normalise task text (case, whitespace, punctuation) for matching.
- [ ] Merge a newly parsed item into an existing one when owner and normalised task match: append the source file and update `last_seen`.
- [ ] Apply the conflicting-due-date rule from T0.1.
- [ ] Never change an item's status from `done` back to `open` on re-ingest.
- **Covers:** EC-1, FR-1.5, FR-3.3, NFR-3
- **Depends on:** T1.1, T1.2, T1.5
- **Done when:** ingesting the duplicate fixtures yields one item with all source files; re-ingest is a no-op.

---

## Phase 2 — Commands

### T2.1 `ingest <folder>`
- [ ] Walk the folder and process each `.md` file through parser → dates → owners → merge → store.
- [ ] Skip malformed files and keep going.
- [ ] Print the summary: files processed, items added, duplicates merged, files skipped with reasons.
- [ ] Error clearly if the folder does not exist or has no `.md` files.
- **Covers:** FR-1.1 – FR-1.6, EC-5, NFR-2, NFR-3
- **Depends on:** T1.2 – T1.6
- **Done when:** running against `tests/fixtures/` gives the expected summary; running it twice gives the same store.

### T2.2 `list`
- [ ] Show items in a table: ID, owner, task, due date, status, source file(s).
- [ ] Add filters `--owner`, `--status open|done|overdue`, `--due-before <date>`, combinable.
- [ ] Compute `overdue` at display time: open and due date earlier than today.
- [ ] Highlight overdue items; fall back to a text marker when colour is not available.
- [ ] Show "no due date", `unassigned` and ambiguous owners clearly.
- [ ] Validate filter values; bad input gives an error and non-zero exit.
- **Covers:** FR-2.1 – FR-2.4, EC-2 – EC-4
- **Depends on:** T1.2
- **Done when:** tests cover each filter, the combinations, and the overdue rule with a fixed "today".

### T2.3 `done <id>`
- [ ] Set the item's status to `done` and save.
- [ ] Unknown ID → clear error, non-zero exit.
- **Covers:** FR-3.1 – FR-3.3
- **Depends on:** T1.2
- **Done when:** tests pass, including "done survives re-ingest" (with T1.6).

### T2.4 `followup <owner>` — email content
- [ ] Select the owner's open and overdue items; exclude `unassigned` items.
- [ ] If the name matches more than one person, list the candidates and ask the user to choose (or accept a full name / email).
- [ ] If there are no open or overdue items, report that and stop.
- [ ] Build the email: recipient, subject, and body listing the items with overdue ones flagged, due dates and source meetings.
- [ ] Add a `--dry-run` / preview mode that prints the draft without contacting Gmail.
- **Covers:** FR-4.1, FR-4.4, FR-4.5, EC-2, EC-4
- **Depends on:** T1.2, T0.1 (email source)
- **Done when:** snapshot tests of the generated email pass.

### T2.5 `followup <owner>` — Gmail draft
- [ ] Authorise the Gmail MCP connector.
- [ ] Create the draft through the connector's create-draft call only.
- [ ] Make sure no code path can call a send operation (wrap the client so only draft creation is exposed).
- [ ] Print the draft link or ID on success; show a clear error if the connector is unavailable or not authorised.
- **Covers:** FR-4.2, FR-4.3, NFR-1
- **Depends on:** T2.4
- **Done when:** a real draft is created in a test mailbox, nothing is sent, and a test asserts that send is never called.

---

## Phase 3 — Quality and release

### T3.1 End-to-end tests
- [ ] Script the full flow over the fixtures: ingest → list (each filter) → done → re-ingest → followup (`--dry-run` and a mocked Gmail client).
- **Covers:** acceptance criteria in requirement.md §9
- **Depends on:** Phase 2

### T3.2 Robustness pass
- [ ] Try unreadable files, odd encodings, very large folders, and a corrupt store; confirm none crash the tool.
- **Covers:** NFR-2

### T3.3 Documentation
- [ ] Write a README: install, note format, each command with examples, Gmail connector setup, and a statement that the tool never sends email.
- **Covers:** NFR-4

### T3.4 Acceptance sign-off
- [ ] Walk through each acceptance criterion in requirement.md §9 and tick it off.

---

## Suggested order

```
T0.1 → T0.2 → T0.3
          ↓
T1.1 → T1.2 ─────────────────────┐
  ↓                              ↓
T1.3 → T1.4 → T1.5 → T1.6     T2.2, T2.3
                       ↓
                     T2.1
                       ↓
               T2.4 → T2.5
                       ↓
          T3.1 → T3.2 → T3.3 → T3.4
```

T1.4 (dates) and T1.5 (owners) can be built in parallel once T1.3 is done. T2.2 and T2.3 only need the store, so they can start early.
