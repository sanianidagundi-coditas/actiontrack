// Configuration: defaults -> <home>/config.json -> environment -> CLI flags (spec T0.2).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { invalidInput } from "./errors.js";

const ConfigSchema = z.object({
  home: z.string().min(1),
  peopleFile: z.string().min(1),
  port: z.coerce.number().int().min(1).max(65535),
  notesRoot: z.string().min(1).nullable(),
  gmail: z.object({
    url: z.string().nullable(),
    token: z.string().nullable(),
    draftTool: z.string().min(1),
  }),
});

/**
 * @param {object} [flags]  { home, people, port }
 * @param {NodeJS.ProcessEnv} [env]
 */
export function loadConfig(flags = {}, env = process.env) {
  const home = path.resolve(flags.home ?? env.ACTIONTRACK_HOME ?? path.join(os.homedir(), ".actiontrack"));

  let fileCfg = {};
  const cfgPath = path.join(home, "config.json");
  if (fs.existsSync(cfgPath)) {
    try {
      fileCfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    } catch (e) {
      throw invalidInput(`${cfgPath} is not valid JSON: ${e.message}`);
    }
  }

  const raw = {
    home,
    peopleFile: path.resolve(
      flags.people ?? env.ACTIONTRACK_PEOPLE ?? fileCfg.peopleFile ?? path.join(home, "people.json"),
    ),
    port: flags.port ?? env.ACTIONTRACK_PORT ?? fileCfg.port ?? 4321,
    notesRoot: env.ACTIONTRACK_NOTES_ROOT ?? fileCfg.notesRoot ?? null,
    gmail: {
      url: env.GMAIL_MCP_URL ?? fileCfg.gmail?.url ?? null,
      // The token is only ever read from the environment, never from a file we might print.
      token: env.GMAIL_MCP_TOKEN ?? null,
      draftTool: env.GMAIL_MCP_DRAFT_TOOL ?? fileCfg.gmail?.draftTool ?? "create_draft",
    },
  };

  const parsed = ConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw invalidInput(`Invalid configuration: ${issue.path.join(".")} ${issue.message}`);
  }
  return parsed.data;
}
