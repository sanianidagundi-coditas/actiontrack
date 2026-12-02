# T2.5 — `followup` command: Gmail draft

| | |
|---|---|
| **Phase** | 2 — Commands |
| **Covers** | FR-4.2, FR-4.3, NFR-1 |
| **Depends on** | [T2.4](../T2.4-followup-email-content/SPEC.md) |
| **Blocks** | T3.1 |
| **Files** | `src/core/gmail.js`, `src/core/services/followupService.js` |
| **Overview** | [SPEC.md](../../SPEC.md) |

## Goal

Save the follow-up email from T2.4 as a Gmail draft through the Gmail MCP connector, with a guarantee in the code that nothing is ever sent.

## Connecting

The Gmail connector is an MCP server reached with the MCP TypeScript SDK over Streamable HTTP.

```js
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export async function createGmailDraftClient({ url, token, draftTool }) {
  // 1. refuse a draftTool name that matches /send/i
  // 2. connect: new StreamableHTTPClientTransport(new URL(url),
  //      { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  // 3. tools/list → check draftTool is listed, and read its input schema
  return { createDraft, close };
}
```

Config (T0.2): `GMAIL_MCP_URL`, `GMAIL_MCP_TOKEN`, `GMAIL_MCP_DRAFT_TOOL` (default `create_draft`).

**Before coding:** connect to the real connector, run `tools/list`, and record the exact draft tool name and its input fields here. The mapping below assumes `to`, `subject`, `body`.

```js
createDraft({ to, subject, body }) → { draftId, link? }
// calls: callTool({ name: draftTool, arguments: { to, subject, body } })
```

Read `draftId` (and a link, if returned) from the tool result. If the result has `isError: true` → `GMAIL_ERROR` with the message from the result.

## Draft-only guarantee

This is the most important rule in the project (FR-4.3, NFR-1). It is enforced in four ways:

1. **Narrow interface:** `gmail.js` exports only `createGmailDraftClient`, which returns only `createDraft` and `close`. The raw MCP `Client` is never returned or exported.
2. **Name check at start:** if the configured draft tool name matches `/send/i`, refuse to start with `GMAIL_ERROR` "the configured Gmail tool looks like a send tool; only draft creation is allowed".
3. **One guarded call path:** every `callTool` goes through one private function:

   ```js
   function callAllowed(name, args) {
     if (name !== draftTool) throw new Error(`Blocked call to Gmail tool '${name}'`);
     return client.callTool({ name, arguments: args });
   }
   ```

4. **Test:** a fake MCP server (see Tests) records every tool call. Across every follow-up test, the only tool ever called is the draft tool.

Also add an ESLint `no-restricted-syntax` rule that fails if `callTool` appears anywhere except `src/core/gmail.js`.

## Errors

All become `GMAIL_ERROR` (CLI exit 3, HTTP 502) with a plain message:

| Problem | Message |
|---------|---------|
| `GMAIL_MCP_URL` or token not set | "Gmail connector is not configured. Set GMAIL_MCP_URL and GMAIL_MCP_TOKEN." |
| Cannot connect / timeout (15 s) | "Could not reach the Gmail connector at <url>." |
| 401 / 403 | "Gmail connector is not authorised. Re-authorise it and try again." |
| Draft tool not listed | "The Gmail connector has no '<name>' tool. Check GMAIL_MCP_DRAFT_TOOL." |
| Tool returned an error | "Gmail refused the draft: <message>" |

The token is never printed, even with `--debug`.

## Flow in `followupService.create`

After T2.4 step 6 (not a dry run):

```
client = await createGmailDraftClient(config)
try   { result = await client.createDraft(draft) }
finally { await client.close() }
return { …, created: true, draftId, link }
```

Item statuses are **not** changed by creating a draft.

## Output

CLI:

```
Draft created for Priya Shah (3 items, 1 overdue).
Review and send it yourself in Gmail: https://mail.google.com/mail/#drafts?compose=…
Nothing was sent.
```

If no link is returned, print the draft ID instead.

HTTP: `POST /api/followups` with `"dryRun": false` → `201 { "draft": {…}, "created": true, "draftId": "…", "link": "…" }`.

## Tests

**Fake MCP server** (`tests/helpers/fakeGmailMcp.js`): an in-process MCP server built with the SDK's `McpServer`, offering `create_draft` and a `send_email` tool. It records every call and can be set to fail with 401, time out, or return `isError`.

- `createDraft` calls `create_draft` with the right arguments and returns the draft ID.
- `send_email` is **never** called in any test (checked in an `after` hook for the whole suite).
- `GMAIL_MCP_DRAFT_TOOL=send_email` → refused at start.
- Each row of the errors table gives the right message and exit code 3.
- The token does not appear in any output, including `--debug`.

**Manual check** (once, before sign-off): create a real draft in a test mailbox, confirm it is in Drafts and not in Sent.

## Done when

All tests pass and the manual check is recorded in [T3.4](../T3.4-acceptance-signoff/SPEC.md).
