# actiontrack — Requirements

## 1. Problem

The team's meeting notes are stored as Markdown files. Action items recorded in them get lost, and follow-up emails are sent late or not at all.

## 2. Goal

Build a small CLI tool, `actiontrack`, that:

- reads meeting notes and pulls out the action items,
- keeps track of those items (owner, task, due date, status),
- drafts follow-up emails for a person to review. The tool never sends email.

## 3. Input: meeting note format

Each meeting note is a `.md` file that contains:

| Element      | Description                                              |
|--------------|----------------------------------------------------------|
| Date         | The date the meeting took place                          |
| Attendees    | The people who attended                                  |
| Free-form notes | Discussion text in any form                          |
| Action items | Checklist lines, e.g. `- [ ] Priya to send the revised quote by Friday` |

An action item line has this shape:

```
- [ ] <Owner> to <task> [by <due date>]
- [x] <Owner> to <task> [by <due date>]    (already completed)
```

## 4. Functional requirements

### 4.1 `actiontrack ingest <folder>`

- **FR-1.1** Parse every `.md` file in `<folder>`.
- **FR-1.2** Read the meeting date and attendees from each note.
- **FR-1.3** Find every action item line (`- [ ]` / `- [x]`).
- **FR-1.4** For each action item, store:
  - **ID**: a unique, stable identifier
  - **Owner**: the person responsible, matched to an attendee where possible
  - **Task**: what has to be done
  - **Due date**: a calendar date (YYYY-MM-DD). Relative dates such as "by Friday" or "next week" are worked out from the meeting date.
  - **Source file**: the note the item came from
  - **Status**: `open` or `done`
- **FR-1.5** Save the items in a persistent local store, so that running `ingest` again does not create duplicates or lose items already marked done.
- **FR-1.6** Print a summary at the end: files processed, items added, duplicates merged, and files skipped with the reason for each.

### 4.2 `actiontrack list`

- **FR-2.1** Show the tracked action items with ID, owner, task, due date, status and source file.
- **FR-2.2** Support these filters, which can be combined:
  - `--owner <name>`
  - `--status open|done|overdue`
  - `--due-before <date>`
- **FR-2.3** An item is **overdue** when it is open and its due date is earlier than today.
- **FR-2.4** Mark overdue items so they stand out in the output (for example with colour or a marker).

### 4.3 `actiontrack done <id>`

- **FR-3.1** Mark the item with the given ID as `done`.
- **FR-3.2** If the ID does not exist, show a clear error and exit with a non-zero code.
- **FR-3.3** Keep the `done` status when notes are ingested again later.

### 4.4 `actiontrack followup <owner>`

- **FR-4.1** Write one follow-up email for the given owner that lists all of their **open** and **overdue** items. Overdue items are flagged as overdue.
- **FR-4.2** Create the email as a **Gmail draft** through the Gmail MCP connector.
- **FR-4.3** The tool must **never send** an email. It only creates drafts for a person to review.
- **FR-4.4** If the owner has no open or overdue items, report that and do not create a draft.
- **FR-4.5** If the owner name matches more than one person, ask the user to say which person is meant (see EC-4).

## 5. Edge cases

| ID   | Case | Required behaviour |
|------|------|--------------------|
| EC-1 | **The same item appears in several meetings** | Treat it as one item. Match items by normalised owner and task text. Keep a list of every source file it appeared in. |
| EC-2 | **Item has no owner** | Store it with the owner set to `unassigned`. Show it in `list`. Leave it out of `followup`. |
| EC-3 | **Item has no due date** | Store it with no due date. It is never overdue. Show it in `list` as "no due date". |
| EC-4 | **Two people share a first name** | Tell owners apart using the attendee list (full name or email). If the owner still cannot be identified, flag the item as ambiguous instead of guessing. |
| EC-5 | **Malformed note** (no date, unreadable file, broken structure) | Skip the file, continue with the other files, and list the skipped file and the reason in the ingest summary. The tool must never crash on bad input. |

## 6. Non-functional requirements

- **NFR-1 Safety:** The tool never sends email. Drafts only.
- **NFR-2 Robustness:** Bad input never stops the run. Errors are reported clearly.
- **NFR-3 Idempotency:** Running `ingest` again on the same folder gives the same stored state.
- **NFR-4 Usability:** Every command supports `--help`. Exit codes are 0 for success and non-zero for errors.
- **NFR-5 Portability:** Runs on Windows, macOS and Linux.
- **NFR-6 Testability:** The parsing, date resolution and de-duplication logic can be unit-tested with sample notes.

## 7. Out of scope

- Sending email automatically
- Editing the source meeting notes (for example ticking `[x]` in the file)
- Sources other than local `.md` files
- A web or graphical interface

## 8. Assumptions and open questions

1. **Format of the date and attendees.** The exact Markdown format is not specified. Assumed: a `Date:` line or front-matter field, and an `Attendees:` line or list. To confirm with sample notes.
2. **Email addresses.** `followup` needs the owner's email address. Where does it come from: the attendee list, or a separate people/config file?
3. **Due date wording.** Which forms must be supported? Assumed: weekday names, "tomorrow", "next week", "EOD", "EOW", and explicit dates. What should happen when a due date cannot be worked out?
4. **Storage.** Assumed: a local JSON or SQLite file. Where should it live?
5. **Conflicting due dates.** If a repeated item has different due dates in different meetings, should the latest meeting win?
6. **`- [x]` in notes.** Should an item ticked in a note be ingested as `done`? Assumed: yes.

## 9. Acceptance criteria

- [ ] `ingest` handles a folder containing valid, duplicate, owner-less, date-less and malformed notes without crashing, and reports the skipped files.
- [ ] `list` shows the correct items for each filter and combination of filters, and overdue items are marked.
- [ ] `done <id>` updates the status, and the status survives a later `ingest`.
- [ ] `followup <owner>` creates exactly one Gmail draft that covers the owner's open and overdue items, and sends nothing.
- [ ] Two owners who share a first name are kept apart, or flagged as ambiguous.
