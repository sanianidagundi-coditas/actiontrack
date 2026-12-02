# T2.4 — `followup` command: email content

| | |
|---|---|
| **Phase** | 2 — Commands |
| **Covers** | FR-4.1, FR-4.4, FR-4.5, EC-2, EC-4 |
| **Depends on** | [T1.2](../T1.2-persistent-store/SPEC.md), [T1.5](../T1.5-owner-resolution/SPEC.md), decision D2 in [T0.1](../T0.1-open-questions/SPEC.md) |
| **Blocks** | T2.5 |
| **Files** | `src/core/services/followupService.js`, `src/core/email.js`, `src/cli/followup.js`, `src/api/routes/followups.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

For one owner, gather their open and overdue items and write a follow-up email. This task produces the email and a `--dry-run` preview. Creating the Gmail draft is [T2.5](../T2.5-followup-gmail-draft/SPEC.md).

## Service

```js
followupService.create(ownerQuery, { dryRun, to, today }) →
  { person, draft: { to, subject, body }, items, excluded, created, draftId?, link?, reason? }
```

## Steps

**1. Find the person.** `ownerQuery` is matched like the `--owner` filter in T2.2, but must end at exactly one person.

| Situation | Result |
|-----------|--------|
| One person matches | Continue |
| `unassigned` | `INVALID_INPUT` "unassigned items have no one to email" (EC-2) |
| No match | `NOT_FOUND` "No owner matching 'Meera'" |
| More than one person (e.g. "Priya") | `AMBIGUOUS_OWNER`: `"Priya" matches Priya Shah <priya.shah@example.com>, Priya Rao <priya.rao@example.com>. Use the full name or email.` (FR-4.5, EC-4) |

The CLI does not prompt interactively, so it stays usable in scripts.

**2. Pick the items:** the person's items with `status === "open"` (overdue items are open, so included).
Ambiguous items that **could** belong to this person (their key is in `candidates`) are **not** included. Return them in `excluded` so the output can say: `1 item for "Priya" was left out because the owner is unclear.`

**3. No items** → return `{ created: false, reason: "no open items" }`. CLI prints `Priya Shah has no open action items. No draft created.` and exits 0 (FR-4.4).

**4. Recipient:** `to` if given, else the person's email. Neither → `INVALID_INPUT` "No email address for Priya Shah. Add it to people.json or pass --to." `to` must be a valid email address.

**5. Build the email** (`src/core/email.js`, see below).

**6. Dry run:** if `dryRun`, return the draft with `created: false` and stop. Otherwise hand over to T2.5.

## Email format

`buildFollowupEmail(person, items, today) → { to, subject, body }` — pure function, plain text.

**Subject:**

- `Follow-up: 3 open action items (1 overdue)`
- `Follow-up: 1 open action item` (singular, no overdue part when zero)

**Body:**

```
Hi Priya,

Here are the action items from recent meetings that are still open for you.

Overdue
  • Send the revised quote — was due Fri 27 Nov (Sales sync, 23 Nov and 30 Nov)

Open
  • Review the mockups — due Fri 4 Dec (Design review, 1 Dec)
  • Draft the Q1 plan — no due date (Standup, 1 Dec)

Reply if any of these are already done or need a new date.

Thanks
```

Rules:

- Greeting uses the first name with its original capitalisation.
- "Overdue" section first, then "Open". A section with no items is left out.
- Within a section, sort by due date, no due date last.
- Task text starts with a capital letter.
- Due: `was due <EEE d MMM>` for overdue, `due <EEE d MMM>` for open, `no due date`, or `due "<raw>" (date unclear)` for unresolved dates.
- Meeting: the note's `title` from front matter if present, otherwise the file name without the date and extension (`sales-sync` → "Sales sync"), with each meeting date.
- No item IDs, file paths or internal fields appear in the email.

## CLI

```
actiontrack followup <owner> [--to <email>] [--dry-run] [--json]
```

`--dry-run` prints the full email (To, Subject, body) and says `Dry run: no draft was created.`

## HTTP

```
POST /api/followups
{ "owner": "Priya Shah", "dryRun": true, "to": null }
→ 200 { "draft": {…}, "created": false, "items": [...], "excluded": [...] }
→ 400 | 404 | 409 (ambiguous owner, with "candidates" in the error body)
```

## Tests

**Email builder** (`tests/unit/email.test.js`): snapshot tests for overdue + open, open only, one item (singular subject), unresolved due date, item from several meetings.

**Service** (`tests/unit/followupService.test.js`): each row of the "Find the person" table; ambiguous items excluded and reported; no items; no email and no `--to`; invalid `--to`.

**CLI / API**: `--dry-run` output snapshot; 409 response contains the candidates.

## Implementation notes

- `--dry-run` works **without** an email address and shows `To: (no email address: …)`. The real notes have no emails, and a preview is still useful.
- The email is looked up from `people.json` at follow-up time, so emails added after ingest are used.
- `Priya N.` also works as the owner query.

## Done when

All tests pass, and `followup "Priya Shah" --dry-run` against the fixtures prints the expected email.
