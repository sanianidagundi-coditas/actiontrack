// Gmail MCP client that can ONLY create drafts (spec T2.5, FR-4.3, NFR-1).
//
// Guarantees:
//  1. This module exports only createGmailDraftClient, which returns only createDraft/close.
//     The raw MCP client never leaves this file.
//  2. A configured tool name that looks like a send tool is refused before connecting.
//  3. Every tool call goes through callAllowed(), which only permits the draft tool.

import { gmailError } from "./errors.js";

// The MCP SDK is slow to load and only needed when a draft is really created.
const loadSdk = async () => {
  const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"),
    import("@modelcontextprotocol/sdk/client/streamableHttp.js"),
  ]);
  return { Client, StreamableHTTPClientTransport };
};

const TIMEOUT_MS = 15_000;
const SEND_LIKE = /send/i;

function withTimeout(promise, ms, url) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(gmailError(`Could not reach the Gmail connector at ${url}.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function isAuthError(e) {
  const msg = String(e?.message ?? "");
  return e?.code === 401 || e?.code === 403 || /\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(msg);
}

/**
 * Build the draft tool's arguments. Defaults to { to, subject, body }; adapts to connectors
 * that name the fields `recipients` (array) or `text` instead.
 */
function draftArguments(schema, { to, subject, body }) {
  const props = schema?.properties ?? {};
  const has = (k) => Object.hasOwn(props, k);
  const args = { subject };
  if (!has("to") && has("recipients")) args.recipients = [to];
  else args.to = to;
  if (!has("body") && has("text")) args.text = body;
  else args.body = body;
  return args;
}

/**
 * @param {{url: string|null, token: string|null, draftTool: string, transportFactory?: Function, timeoutMs?: number}} cfg
 *   transportFactory is for tests: () => Transport. Production uses Streamable HTTP with a bearer token.
 */
export async function createGmailDraftClient({ url, token, draftTool, transportFactory, timeoutMs = TIMEOUT_MS }) {
  if (!draftTool || SEND_LIKE.test(draftTool)) {
    throw gmailError("The configured Gmail tool looks like a send tool; only draft creation is allowed.");
  }
  if (!transportFactory && (!url || !token)) {
    throw gmailError("Gmail connector is not configured. Set GMAIL_MCP_URL and GMAIL_MCP_TOKEN.");
  }

  const { Client, StreamableHTTPClientTransport } = await loadSdk();
  const transport = transportFactory
    ? transportFactory()
    : new StreamableHTTPClientTransport(new URL(url), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      });
  const client = new Client({ name: "actiontrack", version: "0.1.0" });
  const where = url ?? "the configured transport";

  try {
    await withTimeout(client.connect(transport), timeoutMs, where);
  } catch (e) {
    await client.close().catch(() => {});
    if (isAuthError(e)) throw gmailError("Gmail connector is not authorised. Re-authorise it and try again.");
    if (e?.code === "GMAIL_ERROR") throw e;
    throw gmailError(`Could not reach the Gmail connector at ${where}.`);
  }

  let toolSchema;
  try {
    const { tools } = await withTimeout(client.listTools(), timeoutMs, where);
    const tool = tools.find((t) => t.name === draftTool);
    if (!tool) {
      throw gmailError(`The Gmail connector has no '${draftTool}' tool. Check GMAIL_MCP_DRAFT_TOOL.`);
    }
    toolSchema = tool.inputSchema;
  } catch (e) {
    await client.close().catch(() => {});
    if (e?.code === "GMAIL_ERROR") throw e;
    if (isAuthError(e)) throw gmailError("Gmail connector is not authorised. Re-authorise it and try again.");
    throw gmailError(`Could not reach the Gmail connector at ${where}.`);
  }

  // The ONLY path to callTool in the codebase.
  function callAllowed(name, args) {
    if (name !== draftTool || SEND_LIKE.test(name)) throw new Error(`Blocked call to Gmail tool '${name}'`);
    return client.callTool({ name, arguments: args });
  }

  async function createDraft(draft) {
    let result;
    try {
      result = await withTimeout(callAllowed(draftTool, draftArguments(toolSchema, draft)), timeoutMs, where);
    } catch (e) {
      if (e?.code === "GMAIL_ERROR") throw e;
      if (isAuthError(e)) throw gmailError("Gmail connector is not authorised. Re-authorise it and try again.");
      throw gmailError(`Gmail refused the draft: ${e.message}`);
    }
    const text = (result.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("\n");
    if (result.isError) throw gmailError(`Gmail refused the draft: ${text || "unknown error"}`);

    const structured = result.structuredContent ?? {};
    let parsed = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      /* plain text result */
    }
    const draftId =
      structured.draftId ?? structured.id ?? parsed.draftId ?? parsed.id ?? /draft[^\w]*id[^\w]*([\w-]+)/i.exec(text)?.[1] ?? null;
    const link = structured.link ?? structured.url ?? parsed.link ?? parsed.url ?? /(https:\/\/mail\.google\.com\S+)/.exec(text)?.[1] ?? null;
    return { draftId, link };
  }

  return {
    createDraft,
    close: () => client.close().catch(() => {}),
  };
}
