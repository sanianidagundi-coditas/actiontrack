// Robustness cases from spec T3.2 that can run in CI.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { openStore } from "../../src/core/store.js";
import { ingestFolder } from "../../src/core/services/ingestService.js";
import { listItems, markDone } from "../../src/core/services/itemService.js";
import { formatItemTable } from "../../src/cli/format.js";
import { TODAY, tempDir } from "../helpers/tempHome.js";

async function withFolders(fn) {
  const home = await tempDir();
  const notes = await tempDir();
  try {
    await fn({ store: await openStore({ home: home.dir }), notes: notes.dir, home: home.dir });
  } finally {
    await home.cleanup();
    await notes.cleanup();
  }
}

const NOTE = "Date: 2026-12-01\nAttendees: Zoë Ångström, प्रिया शर्मा\n- [ ] Zoë to fix the build by Friday\n";

test("R2/R3/R4: UTF-16 with BOM, UTF-8 with BOM and CRLF all parse", () =>
  withFolders(async ({ store, notes }) => {
    await fs.writeFile(path.join(notes, "a-utf16.md"), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(NOTE.replace("build", "a"), "utf16le")]));
    await fs.writeFile(path.join(notes, "b-bom.md"), `\uFEFF${NOTE.replace("build", "b")}`);
    await fs.writeFile(path.join(notes, "c-crlf.md"), NOTE.replace("build", "c").replace(/\n/g, "\r\n"));
    const s = await ingestFolder(notes, { store });
    assert.deepEqual(s.skipped, []);
    assert.equal(s.itemsAdded, 3);
    const items = (await store.read()).items;
    assert.ok(items.every((i) => i.owner.name === "Zoë Ångström" && i.due.date === "2026-12-04" && i.sources[0].line === 3));
  }));

test("R13: non-Latin names match", () =>
  withFolders(async ({ store, notes }) => {
    await fs.writeFile(path.join(notes, "n.md"), "Date: 2026-12-01\nAttendees: प्रिया शर्मा\n- [ ] @प्रिया: review the copy\n");
    await ingestFolder(notes, { store });
    assert.equal((await store.read()).items[0].owner.name, "प्रिया शर्मा");
  }));

test("R5: a note over 5 MB is skipped", () =>
  withFolders(async ({ store, notes }) => {
    await fs.writeFile(path.join(notes, "big.md"), `Date: 2026-12-01\n${"x".repeat(5 * 1024 * 1024)}`);
    const s = await ingestFolder(notes, { store });
    assert.deepEqual(s.skipped, [{ file: "big.md", reason: "file too large" }]);
  }));

test("R6: 1,000 notes ingest in under 5 s and list in under 1 s", () =>
  withFolders(async ({ store, notes }) => {
    const people = ["Ann Lee", "Bob Ray", "Cid Moe", "Dee Fox", "Eve Kim"];
    let seed = 42;
    const rand = (n) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
    const writes = [];
    for (let i = 0; i < 1000; i++) {
      const date = new Date(Date.UTC(2026, 0, 1) + i * 3_600_000 * 8).toISOString().slice(0, 10);
      const lines = [`# Meeting: Sync ${i}`, i % 20 === 0 ? "" : `Date: ${date}`, `Attendees: ${people.join(", ")}`, ""];
      for (let j = 0; j < 5; j++) {
        const who = people[rand(5)].split(" ")[0];
        lines.push(`- [ ] ${who} to do task ${rand(400)} by Friday`);
      }
      writes.push(fs.writeFile(path.join(notes, `${String(i).padStart(4, "0")}.md`), lines.join("\n")));
    }
    await Promise.all(writes);
    let t0 = performance.now();
    const s = await ingestFolder(notes, { store });
    const ingestMs = performance.now() - t0;
    assert.equal(s.skipped.length, 50);
    assert.ok(ingestMs < 5000, `ingest took ${ingestMs} ms`);
    t0 = performance.now();
    await listItems(store, {}, TODAY);
    assert.ok(performance.now() - t0 < 1000);
  }));

test("R10: concurrent done calls on different items are both saved", () =>
  withFolders(async ({ store, notes, home }) => {
    await fs.writeFile(path.join(notes, "n.md"), "Date: 2026-12-01\n- [ ] Ann to a\n- [ ] Bob to b\n");
    await ingestFolder(notes, { store });
    const [a, b] = (await store.read()).items;
    const other = await openStore({ home });
    await Promise.all([markDone(store, a.id, "cli"), markDone(other, b.id, "api")]);
    assert.ok((await store.read()).items.every((i) => i.status === "done"));
  }));

test("R12: very long task text is stored and truncated in the table", () =>
  withFolders(async ({ store, notes }) => {
    const long = "x".repeat(5000);
    await fs.writeFile(path.join(notes, "n.md"), `Date: 2026-12-01\n- [ ] Ann to ${long}\n`);
    await ingestFolder(notes, { store });
    const items = await listItems(store, {}, TODAY);
    assert.equal(items[0].task.length, 5000);
    const table = formatItemTable(items, 120);
    assert.ok(table.split("\n").every((l) => l.length < 200));
    assert.match(table, /…/);
  }));

test("R11: a home folder that is a file gives STORE_ERROR", async () => {
  const t = await tempDir();
  try {
    const file = path.join(t.dir, "not-a-folder");
    await fs.writeFile(file, "x");
    await assert.rejects(openStore({ home: file }), (e) => e.code === "STORE_ERROR");
  } finally {
    await t.cleanup();
  }
});
