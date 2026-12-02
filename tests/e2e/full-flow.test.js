// End-to-end: the real CLI as a child process (spec T3.1 main scenario).

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { startFakeGmail } from "../helpers/fakeGmailMcp.js";
import { copyNotes, FIXTURE_PEOPLE, REAL_NOTES, ROOT, TODAY, tempDir } from "../helpers/tempHome.js";

const exec = promisify(execFile);
const BIN = path.join(ROOT, "bin", "actiontrack.js");

function runner(env) {
  return async (args) => {
    try {
      const { stdout, stderr } = await exec(process.execPath, [BIN, ...args], { env: { ...process.env, ...env } });
      return { code: 0, stdout, stderr };
    } catch (e) {
      return { code: e.code, stdout: e.stdout, stderr: e.stderr };
    }
  };
}

describe("CLI full flow (fixtures)", () => {
  let home, notes, fake, run;

  before(async () => {
    home = await tempDir();
    notes = await copyNotes();
    fake = await startFakeGmail();
    run = runner({
      ACTIONTRACK_HOME: home.dir,
      ACTIONTRACK_PEOPLE: FIXTURE_PEOPLE,
      ACTIONTRACK_TODAY: TODAY,
      NO_COLOR: "1",
      GMAIL_MCP_URL: fake.url,
      GMAIL_MCP_TOKEN: fake.token,
    });
  });

  after(async () => {
    assert.equal(fake.calls.filter((c) => c.tool !== "create_draft").length, 0, "send tool must never be called");
    await fake.close();
    await home.cleanup();
    await notes.cleanup();
  });

  let quoteId;

  test("1. ingest reports skipped files and exits 0", async () => {
    const r = await run(["ingest", notes.dir]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Ingested 5 files/);
    assert.match(r.stdout, /10 new items, 3 merged duplicates/);
    assert.match(r.stdout, /Skipped 4 files:/);
    assert.match(r.stdout, /malformed-no-date\.md\s+no meeting date/);
    assert.doesNotMatch(r.stdout, /notes\.txt/);
  });

  test("2. list marks overdue items", async () => {
    const r = await run(["list"]);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /OVERDUE/);
    assert.match(r.stdout, /Priya \(\?\)/);
    assert.match(r.stdout, /\? "mid-December"/);
    assert.match(r.stdout, /10 items \(2 overdue\)/);
  });

  test("3. list --owner --status", async () => {
    const r = await run(["list", "--owner", "Priya Shah", "--status", "open", "--json"]);
    const items = JSON.parse(r.stdout);
    assert.ok(items.length > 0 && items.every((i) => i.owner.name === "Priya Shah" && i.status === "open"));
    quoteId = items.find((i) => i.task === "send the revised quote").id;
  });

  test("4. list --status overdue", async () => {
    const items = JSON.parse((await run(["list", "--status", "overdue", "--json"])).stdout);
    assert.equal(items.length, 2);
  });

  test("5. list --due-before", async () => {
    const items = JSON.parse((await run(["list", "--due-before", "2026-12-01", "--json"])).stdout);
    assert.ok(items.length > 0 && items.every((i) => i.due.date && i.due.date < "2026-12-01"));
  });

  test("6-7. done survives re-ingest", async () => {
    const r = await run(["done", quoteId.slice(0, 6)]);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /Marked .* as done: Priya Shah — send the revised quote/);
    const again = await run(["ingest", notes.dir]);
    assert.match(again.stdout, /13 unchanged/);
    const done = JSON.parse((await run(["list", "--status", "done", "--json"])).stdout);
    assert.ok(done.some((i) => i.id === quoteId));
  });

  test("8. followup with a shared first name exits 1 and lists both", async () => {
    const r = await run(["followup", "Priya"]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Priya Rao/);
    assert.match(r.stderr, /Priya Shah/);
  });

  test("9. dry run prints the email and contacts nothing", async () => {
    const before = fake.calls.length;
    const r = await run(["followup", "Priya Rao", "--dry-run"]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /To: {6}priya\.rao@example\.com/);
    assert.match(r.stdout, /Subject: Follow-up: 1 open action item \(1 overdue\)/);
    assert.match(r.stdout, /Dry run: no draft was created\./);
    assert.equal(fake.calls.length, before);
  });

  test("10. followup creates exactly one draft and sends nothing", async () => {
    const before = fake.calls.length;
    const r = await run(["followup", "Priya Rao"]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Draft created for Priya Rao/);
    assert.match(r.stdout, /Nothing was sent\./);
    assert.equal(fake.calls.length, before + 1);
    assert.equal(fake.calls.at(-1).tool, "create_draft");
  });

  test("11. followup unassigned exits 1", async () => {
    assert.equal((await run(["followup", "unassigned"])).code, 1);
  });

  test("12. owner with nothing open: no draft, exit 0", async () => {
    const open = JSON.parse((await run(["list", "--owner", "Arjun", "--status", "open", "--json"])).stdout);
    for (const it of open) await run(["done", it.id]);
    const before = fake.calls.length;
    const r = await run(["followup", "Arjun Mehta"]);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /has no open action items\. No draft created\./);
    assert.equal(fake.calls.length, before);
  });

  test("errors use the documented exit codes", async () => {
    assert.equal((await run(["list", "--status", "late"])).code, 1);
    assert.equal((await run(["done", "ffffffff"])).code, 1);
    assert.equal((await run(["ingest", path.join(home.dir, "missing")])).code, 1);
    assert.equal((await run(["--help"])).code, 0);
  });
});

test("Gmail not configured -> exit 3", async () => {
  const home = await tempDir();
  const notes = await copyNotes();
  try {
    const run = runner({ ACTIONTRACK_HOME: home.dir, ACTIONTRACK_TODAY: TODAY, GMAIL_MCP_URL: "", GMAIL_MCP_TOKEN: "" });
    await run(["ingest", notes.dir]);
    const r = await run(["followup", "Priya Shah"]);
    assert.equal(r.code, 3);
    assert.match(r.stderr, /not configured/);
  } finally {
    await home.cleanup();
    await notes.cleanup();
  }
});

test("corrupt store -> exit 2", async () => {
  const home = await tempDir();
  try {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path.join(home.dir, "store.json"), "{oops");
    const r = await runner({ ACTIONTRACK_HOME: home.dir })(["list"]);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /corrupt/);
  } finally {
    await home.cleanup();
  }
});

test("the team's real notes/ folder ingests without crashing", async () => {
  const home = await tempDir();
  const notes = await copyNotes(REAL_NOTES);
  try {
    const run = runner({ ACTIONTRACK_HOME: home.dir, ACTIONTRACK_TODAY: TODAY, NO_COLOR: "1" });
    const r = await run(["ingest", notes.dir, "--json"]);
    assert.equal(r.code, 0, r.stderr);
    const s = JSON.parse(r.stdout);
    assert.deepEqual(s.skipped.map((k) => k.file).sort(), [
      "2026-09-09-notes-final-v2.md",
      "2026-10-03-sales-pipeline.md",
      "scratch.md",
      "untitled.md",
    ]);
    const items = JSON.parse((await run(["list", "--json"])).stdout);
    const tasks = items.map((i) => i.task);
    // decoys: quoted request, template in a code fence, commented-out line
    assert.ok(!items.some((i) => i.task === "refund affected customers" && i.due.date));
    assert.ok(!tasks.some((t) => /remediate finding|hardware tokens/.test(t)));
    // the revised quote appears in three meetings as one item, closed by the [x] on 15 Sep
    const quote = items.filter((i) => /revised quote to Acme/i.test(i.task));
    assert.equal(quote.length, 1);
    assert.equal(quote[0].owner.name, "Priya Nair");
    assert.equal(quote[0].status, "done");
    assert.equal(quote[0].sources.length, 3);
    // two Priyas in the room -> ambiguous, never guessed
    assert.ok(items.some((i) => i.owner.key === "ambiguous:priya" && /sign off the cutover checklist/.test(i.task)));
    // "Priya S." -> Priya Shah
    assert.equal(items.find((i) => /invoice rounding tests/.test(i.task)).owner.name, "Priya Shah");
  } finally {
    await home.cleanup();
    await notes.cleanup();
  }
});
