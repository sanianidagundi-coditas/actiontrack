// ingest, list, done and followup services against the T0.3 fixtures (today = 2026-12-02).

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { openStore } from "../../src/core/store.js";
import { ingestFolder } from "../../src/core/services/ingestService.js";
import { listItems, markDone, getItem } from "../../src/core/services/itemService.js";
import { createFollowup } from "../../src/core/services/followupService.js";
import { buildFollowupEmail } from "../../src/core/email.js";
import { FIXTURE_NOTES, FIXTURE_PEOPLE, NOW, TODAY, tempDir } from "../helpers/tempHome.js";

const LATE = "2026-12-05T00:00:00.000Z";
let home;
let store;

async function freshStore() {
  const t = await tempDir();
  const s = await openStore({ home: t.dir });
  return { t, s };
}

describe("ingest", () => {
  let summary;
  before(async () => {
    home = await tempDir();
    store = await openStore({ home: home.dir });
    summary = await ingestFolder(FIXTURE_NOTES, { store, now: NOW });
  });
  after(() => home.cleanup());

  test("summary matches the fixtures", () => {
    assert.equal(summary.filesProcessed, 5);
    assert.equal(summary.itemsFound, 13);
    assert.equal(summary.itemsAdded, 10);
    assert.equal(summary.itemsMerged, 3);
    assert.equal(summary.ambiguousOwners, 1);
    assert.equal(summary.unassigned, 2);
    assert.equal(summary.unresolvedDueDates, 1);
    assert.deepEqual(
      summary.skipped.map((s) => s.file),
      ["malformed-bad-frontmatter.md", "malformed-binary.md", "malformed-empty.md", "malformed-no-date.md"],
    );
    assert.ok(!summary.skipped.some((s) => s.file === "notes.txt"));
  });

  test("duplicates merged, later due date wins, ticked item closed", async () => {
    const items = (await store.read()).items;
    const quote = items.find((i) => i.taskKey === "send revised quote");
    assert.equal(quote.sources.length, 2);
    assert.equal(quote.due.date, "2026-12-01");
    const call = items.find((i) => i.taskKey === "book follow up call with acme");
    assert.equal(call.due.date, "2026-12-04");
    const login = items.find((i) => i.taskKey === "fix staging login");
    assert.equal(login.status, "done");
    assert.equal(login.doneBy, "note");
  });

  test("decoys in code fences, quotes and comments are ignored", async () => {
    const tasks = (await store.read()).items.map((i) => i.task);
    for (const decoy of ["fill in the form", "buy everyone lunch", "cancel the offsite"]) {
      assert.ok(!tasks.some((t) => t.includes(decoy)), decoy);
    }
  });

  test("re-ingest is idempotent", async () => {
    const before = (await store.read()).items;
    const again = await ingestFolder(FIXTURE_NOTES, { store, now: "2026-12-03T00:00:00.000Z" });
    assert.equal(again.itemsAdded, 0);
    assert.equal(again.itemsMerged, 0);
    assert.deepEqual((await store.read()).items, before);
  });

  test("missing folder is INVALID_INPUT; empty folder warns", async () => {
    await assert.rejects(ingestFolder(path.join(home.dir, "nope"), { store }), (e) => e.code === "INVALID_INPUT");
    const empty = await tempDir();
    try {
      const s = await ingestFolder(empty.dir, { store });
      assert.deepEqual(s.warnings, ["no .md files found"]);
    } finally {
      await empty.cleanup();
    }
  });
});

describe("list and done", () => {
  before(async () => {
    home = await tempDir();
    store = await openStore({ home: home.dir });
    await ingestFolder(FIXTURE_NOTES, { store, now: NOW });
  });
  after(() => home.cleanup());

  test("overdue filter: due before today and open", async () => {
    const items = await listItems(store, { status: "overdue" }, TODAY);
    assert.deepEqual(items.map((i) => i.task).sort(), ["send the revised quote", "update the style guide"]);
    assert.ok(items.every((i) => i.overdue));
  });

  test("open includes overdue; done lists done", async () => {
    const open = await listItems(store, { status: "open" }, TODAY);
    assert.equal(open.length, 8);
    assert.ok(open[0].overdue && open[1].overdue, "overdue sorted first");
    const done = await listItems(store, { status: "done" }, TODAY);
    assert.deepEqual(done.map((i) => i.task).sort(), ["fix the staging login", "share the deck"]);
  });

  test("owner filter: first name matches both Priyas and the ambiguous item", async () => {
    const items = await listItems(store, { owner: "priya" }, TODAY);
    const keys = new Set(items.map((i) => i.owner.key));
    assert.deepEqual([...keys].sort(), ["ambiguous:priya", "priya rao", "priya shah"]);
    const unassigned = await listItems(store, { owner: "unassigned" }, TODAY);
    assert.equal(unassigned.length, 2);
  });

  test("due-before excludes items without a due date; filters combine", async () => {
    const items = await listItems(store, { dueBefore: "2026-12-02" }, TODAY);
    assert.ok(items.every((i) => i.due.date && i.due.date < "2026-12-02"));
    const combo = await listItems(store, { owner: "Priya Shah", status: "open", dueBefore: "2026-12-05" }, TODAY);
    assert.deepEqual(combo.map((i) => i.task), ["send the revised quote"]);
  });

  test("bad filter values are INVALID_INPUT", async () => {
    await assert.rejects(listItems(store, { status: "late" }, TODAY), (e) => e.code === "INVALID_INPUT");
    await assert.rejects(listItems(store, { dueBefore: "12/05" }, TODAY), (e) => e.code === "INVALID_INPUT");
  });

  test("done by prefix, idempotent, errors for bad IDs, survives re-ingest", async () => {
    const [target] = await listItems(store, { owner: "Priya Rao", status: "open" }, TODAY);
    const r1 = await markDone(store, target.id.slice(0, 5), "cli", NOW);
    assert.equal(r1.alreadyDone, false);
    assert.equal(r1.item.doneBy, "cli");
    const r2 = await markDone(store, target.id, "api", LATE);
    assert.equal(r2.alreadyDone, true);
    assert.equal(r2.item.doneAt, NOW);
    await assert.rejects(markDone(store, "abc", "cli"), (e) => e.code === "INVALID_INPUT");
    await assert.rejects(markDone(store, "ffffffff", "cli"), (e) => e.code === "NOT_FOUND");
    await ingestFolder(FIXTURE_NOTES, { store });
    assert.equal((await getItem(store, target.id, TODAY)).status, "done");
  });
});

describe("followup", () => {
  let peopleNoEmail;
  before(async () => {
    home = await tempDir();
    store = await openStore({ home: home.dir });
    await ingestFolder(FIXTURE_NOTES, { store, now: NOW });
    peopleNoEmail = path.join(home.dir, "people.json");
  });
  after(() => home.cleanup());

  const deps = (extra = {}) => ({ store, peopleFile: FIXTURE_PEOPLE, ...extra });

  test("first name shared by two people is AMBIGUOUS_OWNER with candidates", async () => {
    await assert.rejects(createFollowup("Priya", { today: TODAY, dryRun: true }, deps()), (e) => {
      assert.equal(e.code, "AMBIGUOUS_OWNER");
      assert.match(e.message, /Priya Rao.*Priya Shah|Priya Shah.*Priya Rao/);
      assert.equal(e.details.candidates.length, 2);
      return true;
    });
  });

  test("unassigned and unknown owners are rejected", async () => {
    await assert.rejects(createFollowup("unassigned", { today: TODAY }, deps()), (e) => e.code === "INVALID_INPUT");
    await assert.rejects(createFollowup("Zed", { today: TODAY }, deps()), (e) => e.code === "NOT_FOUND");
  });

  test("dry run builds the email for open items and reports excluded ambiguous items", async () => {
    const r = await createFollowup("Priya Shah", { today: TODAY, dryRun: true }, deps());
    assert.equal(r.created, false);
    assert.equal(r.draft.to, "priya.shah@example.com");
    assert.equal(r.draft.subject, "Follow-up: 2 open action items (1 overdue)");
    assert.deepEqual(r.items.map((i) => i.task).sort(), ["draft the Q1 plan", "send the revised quote"]);
    assert.equal(r.excluded.length, 1);
    assert.match(r.draft.body, /Overdue\n {2}• Send the revised quote — was due Tue 1 Dec \(Sales sync, 23 Nov and 30 Nov\)/);
    assert.match(r.draft.body, /Open\n {2}• Draft the Q1 plan — no due date \(Standup, 1 Dec\)/);
  });

  test("no open items -> no draft", async () => {
    const { t, s } = await freshStore();
    try {
      await ingestFolder(FIXTURE_NOTES, { store: s, now: NOW });
      const open = await listItems(s, { owner: "Arjun", status: "open" }, TODAY);
      for (const it of open) await markDone(s, it.id, "cli");
      const r = await createFollowup("Arjun", { today: TODAY }, { store: s });
      assert.equal(r.created, false);
      assert.equal(r.reason, "no open items");
    } finally {
      await t.cleanup();
    }
  });

  test("no email and no --to is INVALID_INPUT; dry run still works; --to must be valid", async () => {
    const { t, s } = await freshStore();
    const notes = await tempDir();
    try {
      await fs.writeFile(path.join(notes.dir, "n.md"), "Date: 2026-12-01\nAttendees: Zoe Lane\n- [ ] Zoe to write docs\n");
      await ingestFolder(notes.dir, { store: s, now: NOW });
      await fs.writeFile(peopleNoEmail, "[]");
      await assert.rejects(
        createFollowup("Zoe", { today: TODAY, to: null }, { store: s, peopleFile: peopleNoEmail }),
        (e) => e.code === "INVALID_INPUT" && /No email address for Zoe Lane/.test(e.message),
      );
      const dry = await createFollowup("Zoe", { today: TODAY, dryRun: true }, { store: s, peopleFile: peopleNoEmail });
      assert.equal(dry.draft.to, null);
      const withTo = await createFollowup("Zoe", { today: TODAY, dryRun: true, to: "zoe@example.com" }, { store: s });
      assert.equal(withTo.draft.to, "zoe@example.com");
    } finally {
      await t.cleanup();
      await notes.cleanup();
    }
    await assert.rejects(createFollowup("Priya Shah", { today: TODAY, to: "nope" }, deps()), (e) => e.code === "INVALID_INPUT");
  });

  test("non-dry run hands the draft to the Gmail client and closes it", async () => {
    const calls = [];
    let closed = false;
    const fakeFactory = async () => ({
      createDraft: async (d) => {
        calls.push(d);
        return { draftId: "d1", link: "https://mail.google.com/x" };
      },
      close: async () => {
        closed = true;
      },
    });
    const r = await createFollowup("Priya Shah", { today: TODAY }, deps({ gmailClientFactory: fakeFactory }));
    assert.equal(r.created, true);
    assert.equal(r.draftId, "d1");
    assert.equal(calls.length, 1);
    assert.equal(closed, true);
  });
});

test("email builder: singular subject, unresolved due, no internal fields", () => {
  const item = {
    id: "abcd1234",
    task: "chase the vendor",
    due: { date: null, raw: "mid-December", unresolved: true },
    status: "open",
    sources: [{ file: "2026-12-01-standup.md", meetingDate: "2026-12-01", line: 9 }],
  };
  const e = buildFollowupEmail({ fullName: "Arjun Mehta", email: "a@example.com" }, [item], TODAY);
  assert.equal(e.subject, "Follow-up: 1 open action item");
  assert.match(e.body, /^Hi Arjun,/);
  assert.match(e.body, /Chase the vendor — due "mid-December" \(date unclear\) \(Standup, 1 Dec\)/);
  assert.ok(!e.body.includes("abcd1234") && !e.body.includes(".md"));
});
