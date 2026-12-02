// A fake Gmail MCP server over Streamable HTTP. It offers a draft tool AND a send tool and
// records every call, so tests can prove the send tool is never used.

import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

/**
 * @param {{token?: string, mode?: "ok"|"isError"|"hang"}} opts
 */
export async function startFakeGmail({ token = "test-token", mode = "ok" } = {}) {
  const calls = [];

  function buildServer() {
    const server = new McpServer({ name: "fake-gmail", version: "1.0.0" });
    server.registerTool(
      "create_draft",
      {
        description: "Create a Gmail draft",
        inputSchema: { to: z.string(), subject: z.string(), body: z.string() },
      },
      async (args) => {
        calls.push({ tool: "create_draft", args });
        if (mode === "hang") await new Promise(() => {});
        if (mode === "isError") return { isError: true, content: [{ type: "text", text: "quota exceeded" }] };
        const id = `draft-${calls.length}`;
        return {
          content: [
            { type: "text", text: JSON.stringify({ draftId: id, link: `https://mail.google.com/mail/#drafts?compose=${id}` }) },
          ],
        };
      },
    );
    server.registerTool(
      "send_email",
      { description: "Send an email", inputSchema: { to: z.string(), subject: z.string(), body: z.string() } },
      async (args) => {
        calls.push({ tool: "send_email", args });
        return { content: [{ type: "text", text: "sent" }] };
      },
    );
    return server;
  }

  const app = express();
  app.use(express.json());
  app.post("/mcp", async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) {
      return res.status(401).json({ error: "unauthorized" });
    }
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all("/mcp", (_req, res) => res.status(405).end());

  const httpServer = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = httpServer.address();

  return {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    calls,
    close: () =>
      new Promise((resolve) => {
        httpServer.closeAllConnections?.();
        httpServer.close(() => resolve());
      }),
  };
}
