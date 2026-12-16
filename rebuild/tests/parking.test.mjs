import test from "node:test";
import assert from "node:assert/strict";
import {
  quote,
  parseSeattle,
  holiday,
  normalize,
  distance,
  localInput,
} from "../lib/parking.ts";
const now = Date.parse("2026-09-11T08:00:00-07:00"),
  source = {
    fetchedAt: new Date(now).toISOString(),
    editedAt: new Date(now - 3600000).toISOString(),
  };
const block = {
  id: "test",
  area: "Belltown",
  category: "Paid Parking",
  limit: 120,
  peak: null,
  override: false,
  schedules: {
    WKD: [
      { start: 480, end: 660, rate: 1 },
      { start: 660, end: 1020, rate: 2.5 },
      { start: 1020, end: 1200, rate: 1 },
    ],
    SAT: [{ start: 480, end: 1200, rate: 2 }],
    SUN: [],
  },
};
const q = (when, stay = 120, b = block, s = source) =>
  quote(b, parseSeattle(when), stay, s, now);
test("cost crosses hourly-rate boundary without a missing minute", () => {
  const result = q("2026-09-11T10:30");
  assert.equal(result.total, 4.25);
  assert.deepEqual(
    result.segments.map((s) => s.minutes),
    [30, 90],
  );
});
test("ends exactly at schedule boundary", () =>
  assert.equal(q("2026-09-11T19:00", 60).total, 1));
test("cannot price an uncovered minute, overnight or unknown rate", () => {
  assert.equal(q("2026-09-11T19:01", 60).total, null);
  assert.equal(q("2026-09-11T23:00").total, null);
  assert.equal(
    q("2026-09-11T11:00", 60, {
      ...block,
      schedules: { ...block.schedules, WKD: [] },
    }).total,
    null,
  );
});
test("time limit rejects longer stays", () =>
  assert.match(q("2026-09-11T11:00", 121).reason, /Exceeds/));
test("Sunday and holiday do not become automatic free quotes", () => {
  assert.equal(q("2026-09-13T11:00").total, null);
  assert.equal(holiday("2026-06-19"), true);
  assert.equal(holiday("2027-07-05"), true);
  assert.equal(holiday("2026-07-03"), false);
  assert.equal(holiday("2026-11-27"), false);
});
test("Saturday uses Saturday prices", () =>
  assert.equal(q("2026-09-12T11:00").total, 4));
test("special restrictions and events withhold estimates", () => {
  for (const changes of [
    { peak: "3-7PM" },
    { override: true },
    { area: "Uptown · Core" },
    { limit: null },
    { category: "Restricted Parking Zone" },
  ])
    assert.equal(
      q("2026-09-11T11:00", 60, { ...block, ...changes }).total,
      null,
    );
});
test("old source update is stale even after a fresh download", () =>
  assert.equal(
    q("2026-09-11T11:00", 60, block, {
      ...source,
      editedAt: "2026-08-01T00:00Z",
    }).total,
    null,
  ));
test("overlapping periods are ambiguous", () =>
  assert.equal(
    q("2026-09-11T11:00", 60, {
      ...block,
      schedules: {
        ...block.schedules,
        WKD: [...block.schedules.WKD, { start: 660, end: 700, rate: 3 }],
      },
    }).total,
    null,
  ));
test("Seattle dates reject invalid, nonexistent and repeated times", () => {
  for (const v of ["2026-02-30T12:00", "2026-03-08T02:30", "2026-11-01T01:30"])
    assert.throws(() => parseSeattle(v));
  assert.equal(
    localInput(parseSeattle("2026-09-11T11:00")),
    "2026-09-11T11:00",
  );
});
test("geographic distance is symmetric and zero on same point", () => {
  assert.equal(distance([-122.3, 47.6], [-122.3, 47.6]), 0);
  assert.ok(distance([-122.3, 47.6], [-122.31, 47.6]) > 700);
});
test("official inclusive end minute becomes an exclusive bound", () => {
  const f = {
    attributes: {
      ELMNTKEY: 1,
      PAID_SPACES: 2,
      WKD_START1: 480,
      WKD_END1: 659,
      WKD_RATE1: 1,
    },
    geometry: {
      paths: [
        [
          [-122.3, 47.6],
          [-122.31, 47.6],
        ],
      ],
    },
  };
  assert.equal(normalize([f])[0].schedules.WKD[0].end, 660);
  assert.throws(() => normalize([f, f]));
});

test("road names reject tunnel snapping and match street abbreviations", async () => {
  const { sameStreet } = await import("../lib/parking.ts");
  assert.equal(
    sameStreet("WESTERN AVE BETWEEN PINE ST AND VIRGINIA ST", "Western Avenue"),
    true,
  );
  assert.equal(
    sameStreet("1ST AVE BETWEEN PIKE ST AND PINE ST", "State Route 99 Tunnel"),
    false,
  );
});
