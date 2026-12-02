// Terminal output for the CLI (specs T2.1 – T2.5).

import Table from "cli-table3";
import pc from "picocolors";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function formatIngestSummary(s) {
  const lines = [`Ingested ${plural(s.filesProcessed, "file")} from ${s.folder}`];
  const counts = [];
  if (s.itemsAdded) counts.push(`${s.itemsAdded} new ${s.itemsAdded === 1 ? "item" : "items"}`);
  if (s.itemsMerged) counts.push(`${s.itemsMerged} merged ${s.itemsMerged === 1 ? "duplicate" : "duplicates"}`);
  if (s.itemsUnchanged) counts.push(`${s.itemsUnchanged} unchanged`);
  if (counts.length) lines.push(`  ${counts.join(", ")}`);
  const flags = [];
  if (s.ambiguousOwners) flags.push(`${plural(s.ambiguousOwners, "item")} with an ambiguous owner`);
  if (s.unassigned) flags.push(`${s.unassigned} unassigned`);
  if (s.unknownOwners) flags.push(`${s.unknownOwners} with an owner not in the attendee list`);
  if (s.unresolvedDueDates) flags.push(`${s.unresolvedDueDates} with an unresolved due date`);
  if (flags.length) lines.push(`  ${flags.join(", ")}`);
  for (const w of s.warnings) lines.push(pc.yellow(`Warning: ${w}`));
  if (s.skipped.length) {
    lines.push(`Skipped ${plural(s.skipped.length, "file")}:`);
    const width = Math.max(...s.skipped.map((k) => k.file.length));
    for (const k of s.skipped) lines.push(`  ${k.file.padEnd(width)}  ${k.reason}`);
  }
  return lines.join("\n");
}

function ownerLabel(owner) {
  if (owner.key === "unassigned") return "unassigned";
  if (owner.ambiguous) return `${owner.name} (?)`;
  return owner.name;
}

function dueLabel(due) {
  if (due.date) return due.date;
  if (due.unresolved) return `? "${due.raw}"`;
  return "—";
}

function sourceLabel(sources) {
  const latest = sources[sources.length - 1].file;
  return sources.length > 1 ? `${latest} (+${sources.length - 1})` : latest;
}

const truncate = (s, max) => (s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s);

export function formatItemTable(items, columns = process.stdout.columns || 120) {
  if (items.length === 0) return "No items match.";
  const taskWidth = Math.max(20, Math.min(60, columns - 95));
  const table = new Table({
    head: ["ID", "OWNER", "TASK", "DUE", "STATUS", "SOURCE"],
    style: { head: [], border: [], compact: true },
    chars: {
      top: "", "top-mid": "", "top-left": "", "top-right": "", bottom: "", "bottom-mid": "",
      "bottom-left": "", "bottom-right": "", left: "", "left-mid": "", mid: "", "mid-mid": "",
      right: "", "right-mid": "", middle: "  ",
    },
  });
  for (const it of items) {
    const row = [
      it.id,
      ownerLabel(it.owner),
      truncate(it.task, taskWidth),
      dueLabel(it.due),
      it.overdue ? "OVERDUE" : it.status,
      sourceLabel(it.sources),
    ];
    table.push(it.overdue ? row.map((c) => pc.red(c)) : row);
  }
  const overdue = items.filter((i) => i.overdue).length;
  const footer = `\n${plural(items.length, "item")}${overdue ? ` (${overdue} overdue)` : ""}`;
  return table.toString().split("\n").map((l) => l.replace(/^ /, "").trimEnd()).join("\n") + "\n" + footer;
}

export function formatDraft(draft) {
  return [`To:      ${draft.to ?? "(no email address: pass --to or add it to people.json)"}`, `Subject: ${draft.subject}`, "", draft.body].join("\n");
}
