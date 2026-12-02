import { test } from "node:test";
import assert from "node:assert/strict";
import { ActionItemSchema, isOverdue, itemId, personKey } from "../../src/core/models.js";

const item = (over = {}) => ({
  id: "a1b2c3d4",
  owner: { key: "priya shah", name: "Priya Shah", email: null, raw: "Priya Shah", ambiguous: false, candidates: [] },
  task: "send the revised quote",
  taskKey: "send revised quote",
  due: { date: "2026-11-27", raw: "Friday", unresolved: false },
  status: "open",
  doneAt: null,
  doneBy: null,
  sources: [{ file: "a.md", meetingDate: "2026-11-23", line: 14 }],
  createdAt: "2026-12-02T09:15:00.000Z",
  updatedAt: "2026-12-02T09:15:00.000Z",
  ...over,
});

test("itemId is stable and depends on owner and task", () => {
  assert.equal(itemId("a", "b"), itemId("a", "b"));
  assert.match(itemId("a", "b"), /^[0-9a-f]{8}$/);
  assert.notEqual(itemId("a", "b"), itemId("a", "c"));
  assert.notEqual(itemId("a", "b"), itemId("x", "b"));
  assert.equal(itemId("a", "b", 12).slice(0, 8), itemId("a", "b"));
});

test("personKey is the normalised full name, regardless of email", () => {
  assert.equal(personKey({ fullName: "  Priya   SHAH " }), "priya shah");
  assert.equal(personKey({ fullName: "Priya Shah", email: "p@x.com" }), "priya shah");
});

test("isOverdue", () => {
  const today = "2026-12-02";
  assert.equal(isOverdue(item({ due: { date: "2026-12-01", raw: "x", unresolved: false } }), today), true);
  assert.equal(isOverdue(item({ due: { date: "2026-12-02", raw: "x", unresolved: false } }), today), false);
  assert.equal(isOverdue(item({ status: "done", due: { date: "2026-11-01", raw: "x", unresolved: false } }), today), false);
  assert.equal(isOverdue(item({ due: { date: null, raw: null, unresolved: false } }), today), false);
});

test("schema accepts a valid item and rejects bad fields", () => {
  assert.equal(ActionItemSchema.safeParse(item()).success, true);
  assert.equal(ActionItemSchema.safeParse(item({ status: "closed" })).success, false);
  assert.equal(ActionItemSchema.safeParse(item({ due: { date: "27/11/2026", raw: null, unresolved: false } })).success, false);
});
