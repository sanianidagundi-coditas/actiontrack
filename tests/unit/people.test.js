import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDirectory, loadPeopleFile, parseAttendee, resolveOwner } from "../../src/core/people.js";
import { FIXTURE_PEOPLE } from "../helpers/tempHome.js";

const attendees = ["Priya Shah <priya.shah@example.com>", "Priya Rao <priya.rao@example.com>", "Arjun Mehta <arjun@example.com>"];
const dir = buildDirectory(attendees);

test("examples table (spec T1.5)", () => {
  assert.equal(resolveOwner(null, dir).key, "unassigned");
  assert.equal(resolveOwner("Priya Shah", dir).key, "priya shah");
  assert.equal(resolveOwner("priya rao", dir).key, "priya rao");
  assert.equal(resolveOwner("Arjun", dir).key, "arjun mehta");
  assert.equal(resolveOwner("@arjun", dir).key, "arjun mehta");
  assert.equal(resolveOwner("arjun@example.com", dir).key, "arjun mehta");

  const amb = resolveOwner("Priya", dir);
  assert.equal(amb.key, "ambiguous:priya");
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.name, "Priya");
  assert.deepEqual(amb.candidates, ["priya rao", "priya shah"]);

  const meera = resolveOwner("Meera", dir);
  assert.equal(meera.key, "meera");
  assert.equal(meera.email, null);
  assert.equal(meera.unknown, true);
});

test("emails come from the attendee entry", () => {
  assert.equal(resolveOwner("Priya Shah", dir).email, "priya.shah@example.com");
});

test("placeholder owners are unassigned but keep the raw text", () => {
  for (const raw of ["Everyone", "TBD", "Team", "Someone", "Owner"]) {
    const o = resolveOwner(raw, dir);
    assert.equal(o.key, "unassigned", raw);
    assert.equal(o.raw, raw);
  }
});

test('"First L." picks the person with that initial', () => {
  const d = buildDirectory(["Priya Nair", "Priya Shah"]);
  assert.equal(resolveOwner("Priya N.", d).key, "priya nair");
  assert.equal(resolveOwner("Priya S.", d).key, "priya shah");
});

test("the same first name resolves per meeting", () => {
  const onlyRao = buildDirectory(["Priya Rao", "Arjun Mehta"]);
  assert.equal(resolveOwner("Priya", onlyRao).key, "priya rao");
});

test("with no attendee match, everyone known in the ingest is the fallback", () => {
  const known = [parseAttendee("Rahul Mehta"), parseAttendee("Rahul Verma"), parseAttendee("Sam Okafor")];
  const d = buildDirectory([], [], known);
  assert.equal(resolveOwner("Sam", d).key, "sam okafor");
  assert.equal(resolveOwner("Rahul", d).key, "ambiguous:rahul");
});

test("attendee formats", () => {
  assert.deepEqual(
    [parseAttendee("Priya Shah <PS@Example.com>"), parseAttendee("Priya Shah"), parseAttendee("arjun.mehta@example.com")].map(
      (p) => [p.fullName, p.email],
    ),
    [
      ["Priya Shah", "ps@example.com"],
      ["Priya Shah", null],
      ["Arjun Mehta", "arjun.mehta@example.com"],
    ],
  );
});

test("people.json fills in a missing email without creating a duplicate person", () => {
  const fromFile = loadPeopleFile(FIXTURE_PEOPLE);
  const d = buildDirectory(["Priya Shah", "Arjun Mehta"], fromFile);
  assert.equal(d.meeting.filter((p) => p.key === "priya shah").length, 1);
  assert.equal(resolveOwner("Priya Shah", d).email, "priya.shah@example.com");
  assert.equal(resolveOwner("@priya.s", d).key, "priya shah");
  assert.equal(resolveOwner("ps", d).key, "priya shah");
});

test("an invalid people.json is an error, a missing one is not", () => {
  assert.deepEqual(loadPeopleFile(path.join(os.tmpdir(), "does-not-exist-people.json")), []);
  const bad = path.join(os.tmpdir(), `bad-people-${process.pid}.json`);
  fs.writeFileSync(bad, JSON.stringify([{ email: "x@example.com" }]));
  try {
    assert.throws(() => loadPeopleFile(bad), (e) => e.code === "INVALID_INPUT");
  } finally {
    fs.rmSync(bad, { force: true });
  }
});
