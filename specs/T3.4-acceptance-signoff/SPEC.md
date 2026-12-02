# T3.4 — Acceptance sign-off

| | |
|---|---|
| **Phase** | 3 — Quality and release |
| **Covers** | requirement.md §9 |
| **Depends on** | [T3.1](../T3.1-end-to-end-tests/SPEC.md), [T3.2](../T3.2-robustness/SPEC.md), [T3.3](../T3.3-documentation/SPEC.md) |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Confirm, with evidence, that every acceptance criterion is met before release.

## Checklist

Fill in the evidence column with a CI run link, test name, or a short note.

| # | Acceptance criterion | Evidence required | Evidence | ✓ |
|---|----------------------|-------------------|----------|---|
| A1 | `ingest` handles valid, duplicate, owner-less, date-less and malformed notes without crashing, and reports skipped files | T3.1 steps 1, 7 green on all 3 OSes | | [ ] |
| A2 | `list` shows the correct items for each filter and combination, and overdue items are marked | T3.1 steps 2–5 green | | [ ] |
| A3 | `done <id>` updates the status, and it survives a later `ingest` | T3.1 steps 6–7 green | | [ ] |
| A4 | `followup <owner>` creates exactly one Gmail draft covering open and overdue items, and sends nothing | T3.1 steps 9–10 green **and** manual check below | | [ ] |
| A5 | Two owners who share a first name are kept apart, or flagged as ambiguous | T3.1 steps 3, 8 green; T1.5 tests green | | [ ] |

## Other release checks

| # | Check | Evidence | ✓ |
|---|-------|----------|---|
| R1 | Robustness cases R1–R14 green in CI (T3.2) | | [ ] |
| R2 | Manual kill-during-write test R15 done | | [ ] |
| R3 | Coverage of `src/core` ≥ 90% | | [ ] |
| R4 | README and API docs reviewed (T3.3) | | [ ] |
| R5 | Open questions D1–D6 answered and recorded (T0.1) | | [ ] |
| R6 | `npm audit` shows no high or critical issues | | [ ] |

## Manual Gmail check (for A4)

1. Use a test mailbox and connect the Gmail MCP connector to it.
2. Run `actiontrack ingest tests/fixtures/notes` with a fresh home folder.
3. Run `actiontrack followup "Priya Shah"` with `--to` set to the test mailbox.
4. In Gmail: confirm **one** new draft in Drafts with the expected subject and items.
5. Confirm **nothing** new in Sent.
6. Record the date, who did it, and a screenshot link in the Evidence column.

## Sign-off

| Role | Name | Date |
|------|------|------|
| Developer | | |
| Reviewer | | |
| Product owner | | |

## Done when

Every row is ticked with evidence and all three people have signed off.
