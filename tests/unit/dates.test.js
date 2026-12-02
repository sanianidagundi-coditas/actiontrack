import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveDue, parseMeetingDate } from "../../src/core/dates.js";

// Meeting Mon 2026-11-23 (spec T1.4 rules table)
const MON = "2026-11-23";
const cases = [
  [null, MON, null],
  ["today", MON, "2026-11-23"],
  ["EOD", MON, "2026-11-23"],
  ["end of day", MON, "2026-11-23"],
  ["tomorrow", MON, "2026-11-24"],
  ["EOD tomorrow", MON, "2026-11-24"],
  ["Friday", MON, "2026-11-27"],
  ["Fri", MON, "2026-11-27"],
  ["Wed", MON, "2026-11-25"],
  ["next Friday", MON, "2026-12-04"],
  ["next Tuesday", MON, "2026-12-01"],
  ["EOW", MON, "2026-11-27"],
  ["end of the week", MON, "2026-11-27"],
  ["this week", MON, "2026-11-27"],
  ["next week", MON, "2026-12-04"],
  ["end of next week", MON, "2026-12-04"],
  ["end of month", MON, "2026-11-30"],
  ["EOM", MON, "2026-11-30"],
  ["2026-12-05", MON, "2026-12-05"],
  ["Dec 5", MON, "2026-12-05"],
  ["5 December", MON, "2026-12-05"],
  ["December 5th", MON, "2026-12-05"],
  ["12/5", MON, "2026-12-05"],
  ["Wed 16 Dec", MON, "2026-12-16"],
  ["Oct 3rd", "2026-09-30", "2026-10-03"],
  // edge cases
  ["Friday", "2026-11-27", "2026-12-04"], // same weekday -> +7
  ["EOW", "2026-11-29", "2026-11-27"], // Sunday -> Friday of the same Mon–Sun week
  ["tomorrow", "2026-11-30", "2026-12-01"], // month boundary
  ["Jan 4", "2026-12-28", "2027-01-04"], // year boundary
  ["next week", "2026-12-28", "2027-01-08"],
  ["tomorrow", "2028-02-28", "2028-02-29"], // leap year
];

for (const [phrase, meeting, expected] of cases) {
  test(`resolveDue(${JSON.stringify(phrase)}, ${meeting}) -> ${expected}`, () => {
    const r = resolveDue(phrase, meeting);
    assert.equal(r.date, expected);
    assert.equal(r.unresolved, false);
  });
}

for (const phrase of ["soon", "ASAP", "Q1", "TBD", "mid-October", "November", "2026-02-30", "cutover", "10%"]) {
  test(`resolveDue(${phrase}) is unresolved, never guessed`, () => {
    const r = resolveDue(phrase, MON);
    assert.deepEqual(r, { date: null, raw: phrase, unresolved: true });
  });
}

test("no due phrase means no due date and not unresolved", () => {
  assert.deepEqual(resolveDue(null, MON), { date: null, raw: null, unresolved: false });
});

test("parseMeetingDate accepts ISO and written dates with a year", () => {
  assert.equal(parseMeetingDate("2026-09-01"), "2026-09-01");
  assert.equal(parseMeetingDate("9 September 2026"), "2026-09-09");
  assert.equal(parseMeetingDate("Monday, 14 September 2026"), "2026-09-14");
  assert.equal(parseMeetingDate("September 9, 2026"), "2026-09-09");
  assert.equal(parseMeetingDate(new Date(Date.UTC(2026, 8, 16))), "2026-09-16");
});

test("parseMeetingDate rejects vague or invalid dates", () => {
  assert.equal(parseMeetingDate("sometime last week"), null);
  assert.equal(parseMeetingDate("2026-02-30"), null);
  assert.equal(parseMeetingDate("September"), null);
  assert.equal(parseMeetingDate(""), null);
});
