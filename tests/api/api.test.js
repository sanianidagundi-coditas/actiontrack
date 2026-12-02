// HTTP API (supertest against createApp; no listen()).

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { createApp } from "../../src/api/app.js";
import { openStore } from "../../src/core/store.js";
import { loadConfig } from "../../src/core/config.js";
import { createGmailDraftClient } from "../../src/core/gmail.js";
import { startFakeGmail } from "../helpers/fakeGmailMcp.js";
import { copyNotes, FIXTURE_PEOPLE, TODAY, tempDir } from "../helpers/tempHome.js";

describe("API", () => {
  let home, notes, outside, store, app, fake;

  before(async () => {
    home = await tempDir();
    notes = await copyNotes();
    outside = await tempDir();
    fake = await startFakeGmail();
    const env = {
      ACTIONTRACK_HOME: home.dir,
      ACTIONTRACK_NOTES_ROOT: notes.dir,
      ACTIONTRACK_PEOPLE: FIXTURE_PEOPLE,
      ACTIONTRACK_TODAY: TODAY,
      GMAIL_MCP_URL: fake.url,
      GMAIL_MCP_TOKEN: fake.token,
    };
    const config = loadConfig({}, env);
    store = await openStore({ home: config.home });
    app = createApp({ config, store, env });
  });

  after(async () => {
    assert.equal(fake.calls.filter((c) => c.tool !== "create_draft").length, 0, "send tool must never be called");
    await fake.close();
    await Promise.all([home.cleanup(), notes.cleanup(), outside.cleanup()]);
  });

  test("health", async () => {
    const r = await request(app).get("/api/health").expect(200);
    assert.equal(r.body.status, "ok");
  });

  test("ingest: validation and path safety", async () => {
    await request(app).post("/api/ingest").send({}).expect(400);
    await request(app).post("/api/ingest").send({ folder: "../.." }).expect(400);
    await request(app).post("/api/ingest").send({ folder: outside.dir }).expect(400);
    await request(app).post("/api/ingest").set("content-type", "application/json").send("{bad").expect(400);
  });

  test("ingest: a symlink pointing outside the root is refused", async (t) => {
    const link = path.join(notes.dir, "escape");
    try {
      await fs.symlink(outside.dir, link, "junction");
    } catch {
      t.skip("cannot create symlinks here");
      return;
    }
    await request(app).post("/api/ingest").send({ folder: "escape" }).expect(400);
    await fs.rm(link, { recursive: true, force: true });
  });

  test("ingest inside the root", async () => {
    const r = await request(app).post("/api/ingest").send({ folder: notes.dir }).expect(200);
    assert.equal(r.body.summary.filesProcessed, 5);
    assert.equal(r.body.summary.skipped.length, 4);
  });

  test("items: filters, bad values, get by id", async () => {
    const all = await request(app).get("/api/items").expect(200);
    assert.equal(all.body.count, 10);
    const overdue = await request(app).get("/api/items").query({ status: "overdue" }).expect(200);
    assert.equal(overdue.body.count, 2);
    assert.ok(overdue.body.items.every((i) => i.overdue));
    await request(app).get("/api/items").query({ status: "late" }).expect(400);
    await request(app).get("/api/items").query({ dueBefore: "tomorrow" }).expect(400);
    const one = await request(app).get(`/api/items/${all.body.items[0].id}`).expect(200);
    assert.equal(one.body.item.id, all.body.items[0].id);
    const nf = await request(app).get("/api/items/ffffffff").expect(404);
    assert.equal(nf.body.error.code, "NOT_FOUND");
  });

  test("done", async () => {
    const { body } = await request(app).get("/api/items").query({ owner: "Priya Rao", status: "open" });
    const id = body.items[0].id;
    const r = await request(app).post(`/api/items/${id}/done`).expect(200);
    assert.equal(r.body.alreadyDone, false);
    assert.equal(r.body.item.doneBy, "api");
    assert.equal((await request(app).post(`/api/items/${id}/done`).expect(200)).body.alreadyDone, true);
    await request(app).post("/api/items/ab/done").expect(400);
    await request(app).post("/api/items/ffffffff/done").expect(404);
  });

  test("followups: ambiguous owner is 409 with candidates", async () => {
    const r = await request(app).post("/api/followups").send({ owner: "Priya", dryRun: true }).expect(409);
    assert.equal(r.body.error.code, "AMBIGUOUS_OWNER");
    assert.equal(r.body.error.candidates.length, 2);
  });

  test("followups: dry run is 200 and calls nothing", async () => {
    const before = fake.calls.length;
    const r = await request(app).post("/api/followups").send({ owner: "Priya Shah", dryRun: true }).expect(200);
    assert.equal(r.body.created, false);
    assert.match(r.body.draft.subject, /^Follow-up: 2 open action items/);
    assert.equal(fake.calls.length, before);
  });

  test("followups: real run creates exactly one draft (201)", async () => {
    const before = fake.calls.length;
    const r = await request(app).post("/api/followups").send({ owner: "Priya Shah" }).expect(201);
    assert.equal(r.body.created, true);
    assert.match(r.body.draftId, /^draft-/);
    assert.equal(fake.calls.length, before + 1);
    assert.equal(fake.calls.at(-1).tool, "create_draft");
    assert.equal(fake.calls.at(-1).args.to, "priya.shah@example.com");
  });

  test("followups: bad body and unknown owner", async () => {
    await request(app).post("/api/followups").send({}).expect(400);
    await request(app).post("/api/followups").send({ owner: "Priya Shah", to: "not-an-email" }).expect(400);
    await request(app).post("/api/followups").send({ owner: "Nobody Here" }).expect(404);
  });

  test("unknown endpoint is 404", async () => {
    await request(app).get("/api/nope").expect(404);
  });
});

test("ingest over HTTP is 403 without ACTIONTRACK_NOTES_ROOT", async () => {
  const home = await tempDir();
  try {
    const config = loadConfig({}, { ACTIONTRACK_HOME: home.dir });
    const app = createApp({ config, store: await openStore({ home: home.dir }), env: {} });
    const r = await request(app).post("/api/ingest").send({ folder: "." }).expect(403);
    assert.equal(r.body.error.code, "FORBIDDEN");
  } finally {
    await home.cleanup();
  }
});

test("Gmail failures map to 502", async () => {
  const home = await tempDir();
  const notes = await copyNotes();
  try {
    const env = { ACTIONTRACK_HOME: home.dir, ACTIONTRACK_NOTES_ROOT: notes.dir, ACTIONTRACK_TODAY: TODAY };
    const config = loadConfig({}, env);
    const app = createApp({ config, store: await openStore({ home: home.dir }), env, gmailClientFactory: createGmailDraftClient });
    await request(app).post("/api/ingest").send({ folder: notes.dir }).expect(200);
    const r = await request(app).post("/api/followups").send({ owner: "Priya Shah" }).expect(502);
    assert.equal(r.body.error.code, "GMAIL_ERROR");
    assert.match(r.body.error.message, /not configured/);
  } finally {
    await home.cleanup();
    await notes.cleanup();
  }
});
