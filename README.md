# actiontrack

`actiontrack` reads your team's Markdown meeting notes, keeps track of the action items in them, and drafts follow-up emails for you to review.

**actiontrack never sends email. It only creates Gmail drafts; you review and send them yourself.**

## Install

Needs Node.js 20 or later.

```bash
npm install
npm install -g .        # adds the `actiontrack` command
```

## Quick start

```bash
actiontrack ingest notes/                  # read every .md note in the folder
actiontrack list --status overdue          # what is late?
actiontrack done 24975cf3                  # mark an item done (a 4+ character prefix also works)
actiontrack followup "Priya Nair" --dry-run   # preview the follow-up email
actiontrack followup "Priya Nair"             # save it as a Gmail draft
```

## Writing meeting notes

A note needs a **meeting date**. Attendees are optional but help match owners.

```markdown
# Meeting: Quote portal weekly
Date: 2026-09-08
Attendees: Priya Nair, Rahul Mehta, Anita Desai <anita@example.com>

## Action items
- [ ] Priya N. to send revised quote to Acme by Friday
- [ ] Rahul to finish login screen by Wed
- [x] Rahul to set up the staging environment
```

YAML front matter works too (`date:`, `attendees:`, `title:`).

- **Meeting date:** `2026-09-08`, `9 September 2026` or `Monday, 14 September 2026`. A vague date ("sometime last week") makes the note be skipped.
- **Action items:** `- [ ] <Owner> to <task> by <due>`. `*` and `+` bullets, nested items and `[X]` also work. `- [x]` means done.
- **Owners:** a first name, a full name, `First L.` (e.g. `Priya N.`), or `@handle:`. `Anita & Rahul to …` creates one item for each of them. `Lena (with Priya) to …` is owned by Lena. `Everyone`, `Team`, `TBD` and `Someone` count as unassigned.
- **Two people with the same first name:** if both attended and the note only says "Priya", the item is marked **ambiguous** (`Priya (?)`) rather than guessed. Write `Priya N.` or the full name.
- **Ignored on purpose:** checkbox lines inside code blocks, `>` quotes and `<!-- comments -->`. Tables and `ACTION:` lines are not read either; use a checkbox line.

## Due dates

Worked out from the **meeting date**, not today. Weeks run Monday to Sunday.

| You write | Means |
|-----------|-------|
| `today`, `EOD` | the meeting date |
| `tomorrow`, `EOD tomorrow` | the day after the meeting |
| `Friday`, `Fri`, `Wed` | the next one after the meeting (the same weekday means a week later) |
| `next Tuesday` | Tuesday of the following week |
| `EOW`, `end of week`, `this week` | Friday of the meeting's week |
| `next week`, `end of next week` | Friday of the following week |
| `end of month`, `EOM` | last day of the meeting's month |
| `2026-10-14`, `10 Sep`, `Oct 3rd`, `Wed 16 Sep`, `12/5` | that date (`12/5` is month/day; the next one after the meeting) |

Anything else (`ASAP`, `mid-October`, `November`) is kept as written and shown as `? "mid-October"`. It is never guessed, so it is never overdue.

`on <date>` and `before <date>` count only when they are real dates, so "work on the API" or "before cutover" stay part of the task.

## Commands

| Command | What it does |
|---------|--------------|
| `actiontrack ingest <folder> [--json]` | Reads every `.md` file in the folder (not subfolders). Bad notes are skipped and listed; ingest carries on. Running it again never creates duplicates and never reopens items marked done. |
| `actiontrack list [--owner <name>] [--status open\|done\|overdue] [--due-before YYYY-MM-DD] [--json]` | Shows items, overdue first. `open` includes overdue. `--owner priya` matches every Priya; `--owner unassigned` shows unassigned items. |
| `actiontrack done <id>` | Marks an item done. Safe to repeat. |
| `actiontrack followup <owner> [--to <email>] [--dry-run] [--json]` | One email per owner covering their open and overdue items, saved as a Gmail **draft**. Ambiguous items are left out and reported. If the name matches two people, you are asked to be more specific. |
| `actiontrack serve [--port 4321]` | Starts the local HTTP API (see [docs/api.md](docs/api.md)). |

Global options: `--home <dir>`, `--people <file>`, `--debug`.

**Exit codes:** `0` success (including ingests that skipped files), `1` bad input / not found / ambiguous owner, `2` store problem, `3` Gmail problem.

## People file

The notes usually do not contain email addresses. `followup` needs one, so add a `people.json` in the data folder (`~/.actiontrack/people.json`), or pass `--people`:

```json
[
  { "fullName": "Priya Nair", "email": "priya.nair@example.com", "aliases": ["pn"] },
  { "fullName": "Priya Shah", "email": "priya.shah@example.com" }
]
```

Attendees written as `Name <email>` in a note are used too. You can always override the recipient with `--to`.

## Gmail setup

`followup` talks to a Gmail MCP connector over Streamable HTTP.

| Variable | Meaning |
|----------|---------|
| `GMAIL_MCP_URL` | the connector's URL |
| `GMAIL_MCP_TOKEN` | bearer token for the connector (read from the environment only, never printed) |
| `GMAIL_MCP_DRAFT_TOOL` | the connector's draft tool, default `create_draft` |

Check the email first with `--dry-run`. The tool refuses to start if the configured tool name contains "send", and it can only call that one draft tool.

## Configuration

| Setting | Env var | Flag | Default |
|---------|---------|------|---------|
| Data folder | `ACTIONTRACK_HOME` | `--home` | `~/.actiontrack` |
| People file | `ACTIONTRACK_PEOPLE` | `--people` | `<home>/people.json` |
| API port | `ACTIONTRACK_PORT` | `--port` | `4321` |
| Notes root for API ingest | `ACTIONTRACK_NOTES_ROOT` | — | not set (API ingest disabled) |
| Fixed "today" (tests) | `ACTIONTRACK_TODAY` | — | system date |

Settings can also go in `<home>/config.json` (`peopleFile`, `port`, `notesRoot`, `gmail.url`, `gmail.draftTool`).

## Troubleshooting

- **"Store is busy"** — another `actiontrack` command or the server is writing. Try again.
- **"store.json is corrupt"** — the file is never overwritten when this happens. Fix or restore `~/.actiontrack/store.json`, or move it away to start fresh.
- **Ambiguous owner** — use the full name, `First L.`, or the email.
- **"Gmail connector is not authorised"** — re-authorise the connector and update `GMAIL_MCP_TOKEN`.

## Development

```bash
npm test                                    # all tests
npm run test:coverage                       # with coverage
npm run lint
node --test tests/unit/dates.test.js        # one file
node --test --test-name-pattern="Friday" tests/unit/dates.test.js   # matching tests
```

Design documents: [requirement.md](requirement.md), [tasks.md](tasks.md), [SPEC.md](SPEC.md) and the per-task specs in [specs/](specs/).
