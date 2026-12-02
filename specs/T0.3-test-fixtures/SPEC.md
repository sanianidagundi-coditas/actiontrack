# T0.3 — Test fixtures

| | |
|---|---|
| **Phase** | 0 — Decisions and setup |
| **Covers** | NFR-6, EC-1 – EC-5 |
| **Depends on** | [T0.1](../T0.1-open-questions/SPEC.md) (note format D1, date phrases D3) |
| **Blocks** | T1.3 – T1.6, T2.1, T3.1 |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Build one shared set of sample meeting notes that every test uses, covering normal notes and every edge case.

## Files

Location: `tests/fixtures/notes/`. All tests assume **today = 2026-12-02**.

| File | Purpose | Edge case |
|------|---------|-----------|
| `2026-11-23-sales-sync.md` | Valid note with front matter, four action items, relative due dates | — |
| `2026-11-30-sales-sync.md` | Repeats two items from 11-23; one has a new due date | EC-1, D5 |
| `2026-12-01-standup.md` | Plain `Date:` / `Attendees:` header lines; one item with no owner, one with no due date, one with an unresolvable due date ("ASAP") | EC-2, EC-3 |
| `2026-12-01-design-review.md` | Attendees Priya Shah and Priya Rao; items for "Priya" and for "Priya Rao" | EC-4 |
| `2026-12-02-retro.md` | A `- [x]` completed item | D6 |
| `malformed-no-date.md` | Valid structure but no meeting date | EC-5 |
| `malformed-empty.md` | Empty file | EC-5 |
| `malformed-bad-frontmatter.md` | Front matter that is not valid YAML | EC-5 |
| `malformed-binary.md` | Contains NUL bytes | EC-5 |
| `notes.txt` | Not `.md`; must be ignored | — |

Also add the real sample notes collected in T0.1, with anything sensitive removed.

## Example valid note

```markdown
---
date: 2026-11-23
title: Sales sync
attendees:
  - Priya Shah <priya.shah@example.com>
  - Priya Rao <priya.rao@example.com>
  - Arjun Mehta <arjun@example.com>
---

## Notes
Discussed the Acme renewal and the pricing change.

## Action items
- [ ] Priya Shah to send the revised quote by Friday
- [ ] Arjun to book the follow-up call with Acme by next week
- [ ] Update the pricing page
- [x] Priya Rao to share the deck
```

## Example plain-header note

```markdown
# Standup

Date: 2026-12-01
Attendees: Arjun Mehta <arjun@example.com>, Priya Shah <priya.shah@example.com>

- [ ] Arjun to fix the staging login
- [ ] Priya Shah to draft the Q1 plan
- [ ] Clean up the shared drive by EOW
- [ ] Arjun to chase the vendor ASAP
```

## Expected results

Next to each valid note, add `<name>.expected.json` with what the parser and resolvers should produce:

```json
{
  "meetingDate": "2026-11-23",
  "actions": [
    { "line": 14, "checked": false, "ownerKey": "priya.shah@example.com",
      "task": "send the revised quote", "due": "2026-11-27" }
  ]
}
```

Add `tests/fixtures/expected-ingest.json` with the summary expected from ingesting the whole folder (files processed, items added, merged, skipped with reasons).

## Also provide

- `tests/fixtures/people.json` — one entry with aliases and one that only adds an email.
- `tests/helpers/tempHome.js` — creates a temporary `ACTIONTRACK_HOME` per test and removes it afterwards.

## Done when

- All files above are committed.
- Each edge case EC-1 – EC-5 is covered by at least one fixture.
- The `expected.json` files have been checked by hand against the rules in T1.3 – T1.6.
