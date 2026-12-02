// CLI wiring (spec T0.2). Commands only parse input, call a service and format output.

import { Command, Option, InvalidArgumentError } from "commander";
import { loadConfig } from "../core/config.js";
import { openStore } from "../core/store.js";
import { today } from "../core/clock.js";
import { ingestFolder } from "../core/services/ingestService.js";
import { listItems, markDone, STATUSES } from "../core/services/itemService.js";
import { createFollowup } from "../core/services/followupService.js";
import { exitCodeFor } from "../core/errors.js";
import { formatDraft, formatIngestSummary, formatItemTable } from "./format.js";

const VERSION = "0.1.0";

function parsePort(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new InvalidArgumentError("must be a port number");
  return n;
}

/**
 * @param {string[]} argv  full process.argv
 * @param {{stdout?: NodeJS.WritableStream, stderr?: NodeJS.WritableStream, env?: object}} io
 * @returns {Promise<number>} exit code
 */
export async function run(argv, io = {}) {
  const out = io.stdout ?? process.stdout;
  const err = io.stderr ?? process.stderr;
  const env = io.env ?? process.env;
  const print = (s) => out.write(`${s}\n`);
  let exitCode = 0;

  const program = new Command();
  program
    .name("actiontrack")
    .description("Track action items from Markdown meeting notes and draft follow-up emails. Never sends email.")
    .version(VERSION)
    .option("--home <dir>", "data folder (default ~/.actiontrack)")
    .option("--people <file>", "people file with names and emails (default <home>/people.json)")
    .option("--debug", "print stack traces on errors")
    .configureOutput({ writeOut: (s) => out.write(s), writeErr: (s) => err.write(s) })
    .exitOverride();

  const context = async () => {
    const g = program.opts();
    const config = loadConfig({ home: g.home, people: g.people }, env);
    const store = await openStore({ home: config.home });
    return { config, store };
  };

  program
    .command("ingest")
    .description("parse every .md meeting note in a folder and store its action items")
    .argument("<folder>", "folder of meeting notes")
    .option("--json", "print the summary as JSON")
    .action(async (folder, opts) => {
      const { config, store } = await context();
      const summary = await ingestFolder(folder, { store, peopleFile: config.peopleFile });
      print(opts.json ? JSON.stringify(summary, null, 2) : formatIngestSummary(summary));
    });

  program
    .command("list")
    .description("show action items; overdue items are marked")
    .option("--owner <name>", "full name, first name, email or 'unassigned'")
    .addOption(new Option("--status <status>", "filter by status").choices(STATUSES))
    .option("--due-before <date>", "only items due before this date (YYYY-MM-DD)")
    .option("--json", "print items as JSON")
    .action(async (opts) => {
      const { store } = await context();
      const items = await listItems(store, { owner: opts.owner, status: opts.status, dueBefore: opts.dueBefore }, today(env));
      print(opts.json ? JSON.stringify(items, null, 2) : formatItemTable(items));
    });

  program
    .command("done")
    .description("mark an action item as done")
    .argument("<id>", "item ID or a unique prefix of at least 4 characters")
    .action(async (id) => {
      const { store } = await context();
      const { item, alreadyDone } = await markDone(store, id, "cli");
      const who = item.owner.name ?? "unassigned";
      print(
        alreadyDone
          ? `${item.id} is already done (since ${item.doneAt.slice(0, 10)}): ${who} — ${item.task}`
          : `Marked ${item.id} as done: ${who} — ${item.task}`,
      );
    });

  program
    .command("followup")
    .description("create a Gmail DRAFT for one owner's open and overdue items (never sends)")
    .argument("<owner>", "full name, first name or email of the owner")
    .option("--to <email>", "send the draft to this address instead")
    .option("--dry-run", "print the email without contacting Gmail")
    .option("--json", "print the result as JSON")
    .action(async (owner, opts) => {
      const { config, store } = await context();
      const result = await createFollowup(
        owner,
        { dryRun: Boolean(opts.dryRun), to: opts.to ?? null, today: today(env) },
        { store, peopleFile: config.peopleFile, gmailConfig: config.gmail },
      );
      if (opts.json) return print(JSON.stringify(result, null, 2));
      const name = result.person.fullName;
      if (result.excluded.length) {
        const n = result.excluded.length;
        print(`Note: ${n} item${n === 1 ? "" : "s"} for "${name.split(" ")[0]}" ${n === 1 ? "was" : "were"} left out because the owner is unclear.`);
      }
      if (!result.draft) return print(`${name} has no open action items. No draft created.`);
      if (!result.created) {
        print(formatDraft(result.draft));
        return print("Dry run: no draft was created.");
      }
      const overdue = result.draft.subject.match(/\((\d+) overdue\)/)?.[1];
      print(`Draft created for ${name} (${result.items.length} item${result.items.length === 1 ? "" : "s"}${overdue ? `, ${overdue} overdue` : ""}).`);
      print(result.link ? `Review and send it yourself in Gmail: ${result.link}` : `Draft ID: ${result.draftId ?? "(not returned)"}. Review and send it yourself in Gmail.`);
      print("Nothing was sent.");
    });

  program
    .command("serve")
    .description("start the local HTTP API on 127.0.0.1")
    .option("--port <n>", "port (default 4321)", parsePort)
    .action(async (opts) => {
      const g = program.opts();
      const config = loadConfig({ home: g.home, people: g.people, port: opts.port }, env);
      const { startServer } = await import("../api/server.js");
      await startServer(config, { log: print });
      exitCode = null; // keep running
    });

  try {
    await program.parseAsync(argv);
  } catch (e) {
    if (e.code === "commander.helpDisplayed" || e.code === "commander.version" || e.code === "commander.help") return 0;
    if (typeof e.code === "string" && e.code.startsWith("commander.")) return 1;
    err.write(`actiontrack: ${e.message}\n`);
    if (program.opts().debug && e.stack) err.write(`${e.stack}\n`);
    return exitCodeFor(e);
  }
  return exitCode;
}
