import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseNote, splitOwner, splitDue } from "../../src/core/parser.js";
import { FIXTURE_NOTES } from "../helpers/tempHome.js";

const read = (f) => fs.readFileSync(path.join(FIXTURE_NOTES, f), "utf8");
const simplify = (actions) => actions.map(({ line, checked, ownerRaw, task, dueRaw }) => ({ line, checked, ownerRaw, task, dueRaw }));

test("front-matter note", () => {
  const r = parseNote("2026-11-23-sales-sync.md", read("2026-11-23-sales-sync.md"));
  assert.equal(r.ok, true);
  assert.equal(r.note.meetingDate, "2026-11-23");
  assert.equal(r.note.title, "Sales sync");
  assert.deepEqual(r.note.attendees, [
    "Priya Shah <priya.shah@example.com>",
    "Priya Rao <priya.rao@example.com>",
    "Arjun Mehta <arjun@example.com>",
  ]);
  assert.deepEqual(simplify(r.note.actions), [
    { line: 14, checked: false, ownerRaw: "Priya Shah", task: "send the revised quote", dueRaw: "Friday" },
    { line: 15, checked: false, ownerRaw: "Arjun", task: "book the follow-up call with Acme", dueRaw: "next week" },
    { line: 16, checked: false, ownerRaw: null, task: "Update the pricing page", dueRaw: null },
    { line: 17, checked: true, ownerRaw: "Priya Rao", task: "share the deck", dueRaw: null },
  ]);
});

test("plain header lines", () => {
  const r = parseNote("2026-12-01-standup.md", read("2026-12-01-standup.md"));
  assert.equal(r.ok, true);
  assert.equal(r.note.meetingDate, "2026-12-01");
  assert.equal(r.note.title, "Standup");
  assert.equal(r.note.attendees.length, 2);
  assert.deepEqual(
    r.note.actions.map((a) => [a.ownerRaw, a.task, a.dueRaw]),
    [
      ["Arjun", "fix the staging login", "tomorrow"],
      ["Priya Shah", "draft the Q1 plan", null],
      [null, "Clean up the shared drive", "EOW"],
      ["Arjun", "chase the vendor", "mid-December"],
    ],
  );
});

test("code fences, block quotes and HTML comments are not action items", () => {
  const r = parseNote("2026-12-02-retro.md", read("2026-12-02-retro.md"));
  assert.equal(r.ok, true);
  assert.equal(r.note.meetingDate, "2026-12-02");
  assert.deepEqual(simplify(r.note.actions), [
    { line: 17, checked: true, ownerRaw: "Arjun", task: "fix the staging login", dueRaw: null },
  ]);
});

test("multi-line HTML comments are skipped", () => {
  const text = "Date: 2026-12-01\n<!--\n- [ ] Sam to do a thing\n-->\n- [ ] Sam to do the real thing\n";
  const r = parseNote("x.md", text);
  assert.deepEqual(r.note.actions.map((a) => a.task), ["do the real thing"]);
});

test("malformed notes return a reason", () => {
  const cases = {
    "malformed-no-date.md": "no meeting date",
    "malformed-empty.md": "file is empty",
  };
  for (const [file, reason] of Object.entries(cases)) {
    assert.deepEqual(parseNote(file, read(file)), { ok: false, reason });
  }
  const bin = parseNote("malformed-binary.md", fs.readFileSync(path.join(FIXTURE_NOTES, "malformed-binary.md"), "latin1"));
  assert.deepEqual(bin, { ok: false, reason: "file is not text" });
  const fm = parseNote("malformed-bad-frontmatter.md", read("malformed-bad-frontmatter.md"));
  assert.equal(fm.ok, false);
  assert.match(fm.reason, /^invalid front matter/);
  assert.deepEqual(parseNote("x.md", "# M\nDate: sometime last week\n"), {
    ok: false,
    reason: "meeting date 'sometime last week' is not a valid date",
  });
});

test("front matter wins over header lines; **Date:** is recognised", () => {
  const r = parseNote("x.md", "---\ndate: 2026-11-01\n---\nDate: 2026-12-25\n- [ ] Sam to go\n");
  assert.equal(r.note.meetingDate, "2026-11-01");
  assert.equal(parseNote("y.md", "**Date:** 2026-12-01\n").note.meetingDate, "2026-12-01");
});

test("CRLF and BOM give the same result as LF", () => {
  const lf = read("2026-12-01-standup.md").replace(/\r\n/g, "\n");
  const crlf = `\uFEFF${lf.replace(/\n/g, "\r\n")}`;
  assert.deepEqual(parseNote("a.md", crlf), parseNote("a.md", lf));
});

test("a valid note with no action lines is valid", () => {
  const r = parseNote("x.md", "Date: 2026-12-01\nJust chatting.\n");
  assert.equal(r.ok, true);
  assert.deepEqual(r.note.actions, []);
});

test("bullet styles, nesting and [X]", () => {
  const text = "Date: 2026-12-01\n- [ ] Ann to a\n  - [ ] Bob to b\n* [ ] Cid to c\n+ [X] Dee to d\n";
  const r = parseNote("x.md", text);
  assert.deepEqual(r.note.actions.map((a) => [a.ownerRaw, a.checked]), [
    ["Ann", false], ["Bob", false], ["Cid", false], ["Dee", true],
  ]);
});

test("owner splitting table", () => {
  const rows = [
    ["Priya Shah to send the revised quote", ["Priya Shah"], "send the revised quote"],
    ["Arjun will book the follow-up call", ["Arjun"], "book the follow-up call"],
    ["@arjun to chase the vendor ASAP", ["@arjun"], "chase the vendor ASAP"],
    ["@anita: audit colour contrast", ["@anita"], "audit colour contrast"],
    ["Priya N. to send revised quote", ["Priya N."], "send revised quote"],
    ["Anita & Rahul to agree on the API", ["Anita", "Rahul"], "agree on the API"],
    ["Lena (with Priya) to collect feedback", ["Lena"], "collect feedback"],
    ["Update the pricing page", [], "Update the pricing page"],
    ["Make sure to invite Legal", [], "Make sure to invite Legal"],
  ];
  for (const [text, owners, rest] of rows) {
    assert.deepEqual(splitOwner(text), { owners, rest }, text);
  }
});

test("due splitting: by/due always, on/before only for real dates", () => {
  const m = "2026-09-03";
  assert.deepEqual(splitDue("send revised quote to Acme — by Friday", m), { task: "send revised quote to Acme", dueRaw: "Friday" });
  assert.deepEqual(splitDue("cut cloud costs by 10% — proposal by 2026-10-09", m), {
    task: "cut cloud costs by 10% — proposal",
    dueRaw: "2026-10-09",
  });
  assert.deepEqual(splitDue("demo the portal on 2026-10-14", m), { task: "demo the portal", dueRaw: "2026-10-14" });
  assert.deepEqual(splitDue("work on the API", m), { task: "work on the API", dueRaw: null });
  assert.deepEqual(splitDue("snapshot the DB before cutover", m), { task: "snapshot the DB before cutover", dueRaw: null });
  assert.deepEqual(splitDue("write the plan.", m), { task: "write the plan", dueRaw: null });
});

test("parseNote never throws on random input", () => {
  const chars = "-[] x\n#:*>`<!-->@&()abcXYZ0123456789\u0000\uFEFF—";
  for (let i = 0; i < 200; i++) {
    let s = "";
    const len = Math.floor(Math.random() * 200);
    for (let j = 0; j < len; j++) s += chars[Math.floor(Math.random() * chars.length)];
    const r = parseNote("rand.md", s);
    assert.equal(typeof r.ok, "boolean");
  }
});
