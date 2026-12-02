import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeIntoStore, taskKey } from "../../src/core/dedupe.js";

const NOW = "2026-12-02T09:00:00.000Z";
const LATER = "2026-12-03T09:00:00.000Z";
const owner = (key, extra = {}) => ({ key, name: key, email: null, raw: key, ambiguous: false, candidates: [], ...extra });
const due = (date, raw = date) => ({ date, raw, unresolved: false });
const noDue = { date: null, raw: null, unresolved: false };
const p = (o, task, d, meetingDate, file, line, checked = false) => ({
  owner: owner(o),
  task,
  due: d,
  checked,
  source: { file, meetingDate, line },
});

test("taskKey normalises case, punctuation, articles and leading please/to", () => {
  assert.equal(taskKey("Send the revised quote."), "send revised quote");
  assert.equal(taskKey("send  the revised-quote"), "send revised quote");
  assert.equal(taskKey("Please send a revised quote"), "send revised quote");
  assert.equal(taskKey("book the call with Acme's CTO"), "book call with acmes cto");
  assert.equal(taskKey("a"), "a");
  assert.equal(taskKey("The"), "the");
});

test("the same item in two meetings becomes one item with both sources and the later due date", () => {
  const r = mergeIntoStore(
    [],
    [
      p("priya shah", "send the revised quote", due("2026-11-27", "Friday"), "2026-11-23", "a.md", 14),
      p("priya shah", "send the revised quote", due("2026-12-01", "Tuesday"), "2026-11-30", "b.md", 13),
    ],
    NOW,
  );
  assert.equal(r.items.length, 1);
  assert.equal(r.added, 1);
  assert.equal(r.merged, 1);
  assert.deepEqual(r.items[0].sources.map((s) => s.file), ["a.md", "b.md"]);
  assert.equal(r.items[0].due.date, "2026-12-01");
});

test("a later note without a due phrase keeps the earlier due date", () => {
  const r = mergeIntoStore(
    [],
    [
      p("arjun", "book the call", due("2026-12-04"), "2026-11-23", "a.md", 1),
      p("arjun", "book the call", noDue, "2026-11-30", "b.md", 1),
    ],
    NOW,
  );
  assert.equal(r.items[0].due.date, "2026-12-04");
});

test("an older note processed later never overrides a newer due date", () => {
  const first = mergeIntoStore([], [p("arjun", "x", due("2026-12-10"), "2026-12-01", "new.md", 1)], NOW);
  const second = mergeIntoStore(first.items, [p("arjun", "x", due("2026-11-25"), "2026-11-20", "old.md", 1)], LATER);
  assert.equal(second.items[0].due.date, "2026-12-10");
});

test("done stays done; a ticked line closes an open item", () => {
  const first = mergeIntoStore([], [p("arjun", "fix login", noDue, "2026-12-01", "a.md", 1)], NOW);
  first.items[0].status = "done";
  first.items[0].doneBy = "cli";
  first.items[0].doneAt = NOW;
  const again = mergeIntoStore(first.items, [p("arjun", "fix login", noDue, "2026-12-01", "a.md", 1)], LATER);
  assert.equal(again.items[0].status, "done");
  assert.equal(again.items[0].doneBy, "cli");

  const ticked = mergeIntoStore([], [
    p("sam", "ship it", noDue, "2026-12-01", "a.md", 1),
    p("sam", "ship it", noDue, "2026-12-02", "b.md", 1, true),
  ], NOW);
  assert.equal(ticked.items[0].status, "done");
  assert.equal(ticked.items[0].doneBy, "note");
});

test("same task for different owners, and ambiguous vs named owner, stay separate", () => {
  const r = mergeIntoStore(
    [],
    [
      p("priya shah", "review mockups", noDue, "2026-12-01", "a.md", 1),
      p("priya rao", "review mockups", noDue, "2026-12-01", "a.md", 2),
      p("ambiguous:priya", "review mockups", noDue, "2026-12-01", "a.md", 3),
    ],
    NOW,
  );
  assert.equal(r.items.length, 3);
});

test("merging the same input twice is a no-op", () => {
  const input = [
    p("priya shah", "send quote", due("2026-11-27"), "2026-11-23", "a.md", 14),
    p("priya shah", "send quote", due("2026-12-01"), "2026-11-30", "b.md", 13),
    p("arjun", "fix login", noDue, "2026-12-02", "c.md", 3, true),
  ];
  const first = mergeIntoStore([], input, NOW);
  const second = mergeIntoStore(first.items, input, LATER);
  assert.equal(second.added, 0);
  assert.equal(second.merged, 0);
  assert.equal(second.unchanged, 3);
  assert.deepEqual(second.items, first.items);
});
