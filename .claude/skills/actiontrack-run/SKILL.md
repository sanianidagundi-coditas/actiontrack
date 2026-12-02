---
name: actiontrack-run
description: Operate the actiontrack CLI in this repo — ingest a folder of Markdown meeting notes, list/filter action items (by owner, open/done/overdue, due date), mark items done, and create Gmail follow-up DRAFTS for an owner. Use this whenever the user wants to process meeting notes, see who owes what, check overdue items, close out an action item, or chase someone up by email — even if they don't say "actiontrack" (e.g. "what's overdue?", "load these notes", "mark the quote item done", "draft a reminder to Priya"). Also use it when an actiontrack command errors and the user wants it fixed.
---

# Running actiontrack

actiontrack turns `- [ ] <Owner> to <task> [by <due>]` lines in meeting notes into tracked items, stored in one JSON file. The normal flow is **ingest → list → done → followup**. The tool never sends email. The most it does is create a Gmail draft, and the user sends it themselves.

## How to invoke it

Run from the repo root with `node bin/actiontrack.js <global options> <command> ...`. This works whether or not `npm link` has been run. If `node_modules` is missing, run `npm install` first.

Global options go **before** the command:
- `--home <dir>` sets the data folder. The default is `~/.actiontrack`, which holds the user's real items.
- `--people <file>` is a JSON list of `{fullName, email, aliases}`. Owner matching and email lookup use it. The default is `<home>/people.json`.
- `--debug` prints stack traces on errors.

The shell is usually PowerShell on this machine. Never type `<` or `>` around arguments (PowerShell treats them as redirection), and quote paths or names that contain spaces.

**Choose the data folder deliberately.** If the user is trying the tool out, running a demo or working with `tests/fixtures/`, use a throwaway `--home` (for example in the scratchpad or `./tmp-home`) so their real store isn't changed. Use the default home only when they're working with their own notes. Keep using the same `--home` and `--people` for the whole session. If people.json differs between runs, the same owner can resolve differently, and the items get new IDs.

When you need to read results yourself, use `--json` (ingest, list and followup support it). Show the user the normal table or summary, because that's easier to read.

## 1. Ingest

```
node bin/actiontrack.js --people <people.json> ingest "<notes folder>"
```

Read the summary and tell the user what needs their attention, not only the totals:
- **Skipped files**, with the reason for each (no meeting date, broken front matter, empty, binary). Skipping is by design and the rest of the folder is still ingested. The fix is to edit the note, usually by adding `date: YYYY-MM-DD` to its front matter or a `Date:` line.
- **Ambiguous owners.** A first name matches two attendees (e.g. two Priyas). Suggest writing the full name in the note.
- **Unassigned items**, where the action line has no owner.
- **Unresolved due dates**, where the phrase couldn't be converted (e.g. "mid-December"). The item is kept with its raw text.

Re-ingesting the same folder is safe. Repeated items are merged and items already done stay done. So when notes change, ingest again rather than editing the store.

## 2. List

```
node bin/actiontrack.js list [--owner "<name|email|unassigned>"] [--status open|done|overdue] [--due-before YYYY-MM-DD]
```

Filters can be combined. Overdue means open with a due date before today. It's worked out each time you list, so it isn't stored. In the table, `—` means no due date, `? "phrase"` means a phrase that couldn't be resolved, and `Name (?)` means an ambiguous owner. To answer questions like "what does Arjun owe?" or "what's overdue this week?", pick the right filters and don't dump the whole list.

## 3. Mark done

```
node bin/actiontrack.js done <id or prefix of 4+ chars>
```

There is no undo command. Before running it, make sure you have the right item: confirm the owner and task from `list`. If the user described the item in words ("the quote one"), find its ID with `list --json` and say which item you're marking. If a prefix matches several items, the tool lists them, so use more characters. Marking an item that's already done is harmless.

## 4. Follow-up draft

Always do a dry run first and show the user the draft:

```
node bin/actiontrack.js --people <people.json> followup "<Full Name or email>" --dry-run
```

Then create the real Gmail draft only after the user says so. Creating it writes to their mailbox, so the dry run is how they check the recipient and contents first.

```
node bin/actiontrack.js --people <people.json> followup "<Full Name or email>" [--to someone@x.com]
```

Common outcomes:
- **`"Priya" matches Priya Shah <…>, Priya Rao <…>`**: ask the user which person they mean, then rerun with the full name or email. Don't pick one for them.
- **"No email address for X"**: add the person to the people file, or pass `--to`.
- **"Note: N items … left out because the owner is unclear"**: tell the user. Those are ambiguous items, and they can be fixed by putting the full name in the note and re-ingesting.
- **"has no open action items"**: no draft is needed. Say so.
- **The Gmail connector isn't configured or authorised**: a real draft needs the env vars `GMAIL_MCP_URL` and `GMAIL_MCP_TOKEN`, and optionally `GMAIL_MCP_DRAFT_TOOL` (default `create_draft`). Ask the user to set them in their own shell. Don't write the token into a file or command history you'll show back. If it can't be set up, the dry-run output is still a usable email they can copy.

Don't try to send email by any other route, and don't point `GMAIL_MCP_DRAFT_TOOL` at a send tool. The code refuses tool names that contain "send", and the user is expected to review the draft before it goes out.

## When something fails

Exit codes: `1` means bad input, not found or ambiguous. `2` means a store problem. `3` means a Gmail connector problem. `70` means an unexpected error, so rerun with `--debug`.

- **"store.json is corrupt"** or **"written by a newer version"**: don't delete or hand-edit the store, because it's the user's only record of done items. Report the error, and offer to back up the file and investigate.
- **"Store is busy"**: another actiontrack process holds the lock. Wait a moment and retry.
- **"Folder not found"**: check the path and the quoting.
- **Commander errors** (unknown option, missing argument): check `node bin/actiontrack.js <command> --help`.

## Reporting back

Keep it short and lead with what the user asked: the items, the draft, or what changed. Mention skipped files, ambiguous or unassigned owners and overdue counts when they're relevant. When you created a draft, give the link or ID and remind them it's in Gmail Drafts, unsent.
