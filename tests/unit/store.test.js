import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { openStore } from "../../src/core/store.js";
import { tempDir } from "../helpers/tempHome.js";

const sampleItem = (id = "a1b2c3d4") => ({
  id,
  owner: { key: "unassigned", name: null, email: null, raw: null, ambiguous: false, candidates: [] },
  task: "update the pricing page",
  taskKey: "update pricing page",
  due: { date: null, raw: null, unresolved: false },
  status: "open",
  doneAt: null,
  doneBy: null,
  sources: [{ file: "a.md", meetingDate: "2026-11-23", line: 3 }],
  createdAt: "2026-12-02T09:00:00.000Z",
  updatedAt: "2026-12-02T09:00:00.000Z",
});

test("first open creates the folder and an empty store", async () => {
  const t = await tempDir();
  try {
    const home = path.join(t.dir, "nested", "home");
    const store = await openStore({ home });
    assert.deepEqual(await store.read(), { version: 1, items: [], lastIngest: null });
  } finally {
    await t.cleanup();
  }
});

test("write then read round-trips", async () => {
  const t = await tempDir();
  try {
    const store = await openStore({ home: t.dir });
    const result = await store.update((data) => {
      data.items.push(sampleItem());
      return "ok";
    });
    assert.equal(result, "ok");
    const again = await openStore({ home: t.dir });
    assert.deepEqual((await again.read()).items, [sampleItem()]);
    assert.ok((await fs.readFile(store.file, "utf8")).endsWith("\n"));
  } finally {
    await t.cleanup();
  }
});

test("a throwing callback leaves the file unchanged", async () => {
  const t = await tempDir();
  try {
    const store = await openStore({ home: t.dir });
    const before = await fs.readFile(store.file, "utf8");
    await assert.rejects(store.update((data) => {
      data.items.push(sampleItem());
      throw new Error("boom");
    }));
    assert.equal(await fs.readFile(store.file, "utf8"), before);
    // and the lock was released
    await store.update(() => {});
  } finally {
    await t.cleanup();
  }
});

test("corrupt files give STORE_ERROR and are never overwritten", async () => {
  const t = await tempDir();
  try {
    const store = await openStore({ home: t.dir });
    for (const bad of ["{not json", JSON.stringify({ version: 1, items: [{ id: "zz" }], lastIngest: null })]) {
      await fs.writeFile(store.file, bad);
      await assert.rejects(store.read(), (e) => e.code === "STORE_ERROR" && /corrupt/.test(e.message));
      await assert.rejects(store.update(() => {}), (e) => e.code === "STORE_ERROR");
      assert.equal(await fs.readFile(store.file, "utf8"), bad);
    }
  } finally {
    await t.cleanup();
  }
});

test("a store from a newer version is refused", async () => {
  const t = await tempDir();
  try {
    const store = await openStore({ home: t.dir });
    await fs.writeFile(store.file, JSON.stringify({ version: 99, items: [], lastIngest: null }));
    await assert.rejects(store.read(), /newer version/);
  } finally {
    await t.cleanup();
  }
});

test("a leftover .tmp file does not break the next run", async () => {
  const t = await tempDir();
  try {
    const store = await openStore({ home: t.dir });
    await fs.writeFile(`${store.file}.tmp`, "half-written garbage");
    await store.update((d) => d.items.push(sampleItem()));
    assert.equal((await store.read()).items.length, 1);
  } finally {
    await t.cleanup();
  }
});

test("concurrent updates are both applied", async () => {
  const t = await tempDir();
  try {
    const a = await openStore({ home: t.dir });
    const b = await openStore({ home: t.dir });
    await Promise.all([
      a.update((d) => d.items.push(sampleItem("aaaaaaaa"))),
      b.update((d) => d.items.push(sampleItem("bbbbbbbb"))),
    ]);
    const ids = (await a.read()).items.map((i) => i.id).sort();
    assert.deepEqual(ids, ["aaaaaaaa", "bbbbbbbb"]);
  } finally {
    await t.cleanup();
  }
});

test("a stale lock is taken over", async () => {
  const t = await tempDir();
  try {
    const store = await openStore({ home: t.dir });
    const lockDir = `${store.file}.lock`;
    await fs.mkdir(lockDir);
    const old = new Date(Date.now() - 60_000);
    await fs.utimes(lockDir, old, old);
    await store.update((d) => d.items.push(sampleItem()));
    assert.equal((await store.read()).items.length, 1);
  } finally {
    await t.cleanup();
  }
});
