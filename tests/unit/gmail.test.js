// The draft-only guarantee (spec T2.5), tested against a real MCP server over HTTP.

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createGmailDraftClient } from "../../src/core/gmail.js";
import { startFakeGmail } from "../helpers/fakeGmailMcp.js";

const draft = { to: "p@example.com", subject: "Follow-up", body: "Hi" };

describe("gmail draft client", () => {
  let fake;
  before(async () => {
    fake = await startFakeGmail();
  });
  after(async () => {
    // The send tool must never have been called by any test in this suite.
    assert.equal(fake.calls.filter((c) => c.tool !== "create_draft").length, 0);
    await fake.close();
  });

  test("creates a draft with the right arguments", async () => {
    const client = await createGmailDraftClient({ url: fake.url, token: fake.token, draftTool: "create_draft" });
    try {
      const r = await client.createDraft(draft);
      assert.match(r.draftId, /^draft-\d+$/);
      assert.match(r.link, /^https:\/\/mail\.google\.com\//);
    } finally {
      await client.close();
    }
    assert.deepEqual(fake.calls.at(-1), { tool: "create_draft", args: draft });
  });

  test("the client exposes only createDraft and close", async () => {
    const client = await createGmailDraftClient({ url: fake.url, token: fake.token, draftTool: "create_draft" });
    try {
      assert.deepEqual(Object.keys(client).sort(), ["close", "createDraft"]);
    } finally {
      await client.close();
    }
  });

  test("a send-like tool name is refused before connecting", async () => {
    const before = fake.calls.length;
    for (const name of ["send_email", "SendDraft", "gmail_send"]) {
      await assert.rejects(
        createGmailDraftClient({ url: fake.url, token: fake.token, draftTool: name }),
        (e) => e.code === "GMAIL_ERROR" && /only draft creation/.test(e.message),
      );
    }
    assert.equal(fake.calls.length, before);
  });

  test("missing configuration", async () => {
    await assert.rejects(
      createGmailDraftClient({ url: null, token: null, draftTool: "create_draft" }),
      (e) => e.code === "GMAIL_ERROR" && /not configured/.test(e.message),
    );
  });

  test("wrong token -> not authorised, and the token is not in the message", async () => {
    await assert.rejects(
      createGmailDraftClient({ url: fake.url, token: "wrong-secret", draftTool: "create_draft" }),
      (e) => e.code === "GMAIL_ERROR" && /not authorised/.test(e.message) && !e.message.includes("wrong-secret"),
    );
  });

  test("unknown draft tool", async () => {
    await assert.rejects(
      createGmailDraftClient({ url: fake.url, token: fake.token, draftTool: "make_draft" }),
      (e) => e.code === "GMAIL_ERROR" && /no 'make_draft' tool/.test(e.message),
    );
  });

  test("unreachable server", async () => {
    await assert.rejects(
      createGmailDraftClient({ url: "http://127.0.0.1:1/mcp", token: "t", draftTool: "create_draft", timeoutMs: 3000 }),
      (e) => e.code === "GMAIL_ERROR" && /Could not reach/.test(e.message),
    );
  });
});

test("tool error result -> Gmail refused the draft", async () => {
  const fake = await startFakeGmail({ mode: "isError" });
  try {
    const client = await createGmailDraftClient({ url: fake.url, token: fake.token, draftTool: "create_draft" });
    try {
      await assert.rejects(client.createDraft(draft), (e) => e.code === "GMAIL_ERROR" && /quota exceeded/.test(e.message));
    } finally {
      await client.close();
    }
  } finally {
    await fake.close();
  }
});

test("a hanging draft call times out", async () => {
  const fake = await startFakeGmail({ mode: "hang" });
  try {
    const client = await createGmailDraftClient({ url: fake.url, token: fake.token, draftTool: "create_draft", timeoutMs: 500 });
    try {
      await assert.rejects(client.createDraft(draft), (e) => e.code === "GMAIL_ERROR" && /Could not reach/.test(e.message));
    } finally {
      await client.close();
    }
  } finally {
    await fake.close();
  }
});
