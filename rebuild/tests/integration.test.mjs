import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
const root = fileURLToPath(new URL("../", import.meta.url));
await fs.mkdir(path.join(root, "work"), { recursive: true });
const temp = await fs.mkdtemp(path.join(root, "work/test-"));
for (const name of [
  "parking",
  "places",
  "routing",
  "inventory",
  "planner",
  "city",
]) {
  let source = await fs.readFile(path.join(root, `lib/${name}.ts`), "utf8");
  source = source
    .replace(/from ["']\.\/([a-z]+)["']/g, (_, n) => `from './${n}.mjs'`)
    .replace(
      /from ["']zod["']/g,
      `from '${pathToFileURL(path.join(root, "node_modules/zod/index.js"))}'`,
    )
    .replace(
      /from ["']@\/data\/inventory.json["']/g,
      `from '${pathToFileURL(path.join(root, "data/inventory.json"))}' with {type:'json'}`,
    );
  await fs.writeFile(
    path.join(temp, `${name}.mjs`),
    ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    }).outputText,
  );
}
const { plan } = await import(pathToFileURL(path.join(temp, "planner.mjs")));
const { placeCandidates } = await import(
  pathToFileURL(path.join(temp, "places.mjs"))
);
const { cityData } = await import(pathToFileURL(path.join(temp, "city.mjs")));
const snapshot = JSON.parse(
  await fs.readFile(path.join(root, "data/inventory.json"), "utf8"),
);
const frozen = Date.parse(snapshot.fetchedAt) + 1800000;
const next = new Date(frozen + 86400000);
if (next.getUTCDay() === 0) next.setUTCDate(next.getUTCDate() + 1);
const input = {
  origin: {
    name: "Fremont",
    detail: "Fremont Seattle",
    point: [-122.352639, 47.657727],
  },
  destination: {
    name: "Pike Place Market",
    detail: "85 Pike St",
    point: [-122.3408, 47.6083],
  },
  when: next.toISOString().slice(0, 10) + "T11:00",
  mode: "arrival",
  stay: 120,
  radius: 800,
  sort: "price",
  budget: null,
};
const clock = Date.now,
  fetchOriginal = globalThis.fetch;
Date.now = () => frozen;
test.after(async () => {
  Date.now = clock;
  globalThis.fetch = fetchOriginal;
  await fs.rm(temp, { recursive: true, force: true });
});
const walkingResponse = (meters) => async (url) => {
  assert.ok(String(url).includes("routed-foot"));
  const count = new URL(String(url)).searchParams
    .get("sources")
    .split(";").length;
  return Response.json({
    code: "Ok",
    distances: Array.from({ length: count }, () => [meters]),
    sources: Array.from({ length: count }, () => ({ distance: 0 })),
    destinations: [{ distance: 0 }],
  });
};
test("selected addresses are used without geocoding them a second time", async () => {
  let requests = 0;
  globalThis.fetch = async (url) => {
    if (!String(url).includes("routed-foot")) {
      requests++;
      throw Error("Unexpected provider");
    }
    return walkingResponse(100)(url);
  };
  const result = await plan(input);
  assert.equal(requests, 0);
  assert.equal(result.destination.name, "Pike Place Market");
  assert.ok(result.results.some((r) => r.quote.total !== null));
});
test("routing outage returns parking with unknown arrival rather than rejecting trip", async () => {
  globalThis.fetch = async (url) =>
    String(url).includes("routed-foot")
      ? walkingResponse(100)(url)
      : new Response("{}", { status: 503 });
  const result = await plan({ ...input, mode: "departure", budget: 2 });
  assert.equal(result.routingStatus, "unavailable");
  assert.ok(result.results.length > 0);
  assert.ok(
    result.results.every((r) => r.arrival === null && r.quote.total === null),
  );
});
test("invalid destination is rejected before calling providers", async () => {
  await assert.rejects(
    plan({ ...input, destination: { ...input.destination, point: [0, 0] } }),
    /Seattle/,
  );
});
test("landmark matches remain selectable, while duplicate nearby points and other cities are removed", () => {
  const hit = (address, x, city = "Seattle") => ({
    address,
    score: 100,
    location: { x, y: 47.608 },
    attributes: { Place_addr: "Example address", City: city },
  });
  const places = placeCandidates(
    [
      hit("Market", -122.34),
      hit("Market", -122.34001),
      hit("Market", -122.33),
      hit("Other", -122.32, "Tukwila"),
    ],
    "destination",
  );
  assert.equal(places.length, 2);
});
test("city rate statistics use paid-space weighting and distinguish missing fields", () => {
  const block = (id, spaces, rate, limit) => ({
    id,
    spaces,
    area: "Test area",
    street: "Example",
    side: "E",
    limit,
    peak: null,
    override: false,
    category: "Paid Parking",
    point: [-122.3, 47.6],
    paths: [],
    schedules: { WKD: [{ start: 600, end: 800, rate }], SAT: [], SUN: [] },
  });
  const data = cityData(
    {
      fetchedAt: new Date(Date.now()).toISOString(),
      editedAt: new Date(Date.now()).toISOString(),
      source: "test",
      delivery: "test",
      excludedRecords: [],
      blocks: [block("a", 2, 1, 120), block("b", 8, 3, null)],
    },
    "WKD",
    720,
  );
  assert.equal(data.areas[0].weightedRate, 2.6);
  assert.equal(data.areas[0].missing, 1);
  assert.equal(
    cityData(
      { ...data, source: "test", blocks: [block("a", 2, 1, 120)] },
      "SAT",
      720,
    ).areas[0].weightedRate,
    null,
  );
});

test("pedestrian detours beyond the chosen walk are excluded without widening the limit", async () => {
  globalThis.fetch = walkingResponse(450);
  const result = await plan({ ...input, radius: 200 });
  assert.equal(result.results.length, 0);
  assert.ok(result.walkExcluded > 0);
  assert.equal(result.walkLimit, 200);
});
test("a one-hour stay never includes shorter, unknown-limit, or non-parking blocks", async () => {
  globalThis.fetch = walkingResponse(100);
  const result = await plan({
    ...input,
    stay: 60,
    radius: 800,
    sort: "distance",
  });
  assert.ok(result.results.length > 0);
  assert.ok(
    result.results.every(
      (c) => c.block.limit >= 60 && c.block.category === "Paid Parking",
    ),
  );
  for (let i = 1; i < result.results.length; i++)
    assert.ok(result.results[i].walkMeters >= result.results[i - 1].walkMeters);
});
test("walking failures stay explicitly unverified, never fabricated as short walks", async () => {
  globalThis.fetch = async () => {
    throw Error("Offline");
  };
  const result = await plan({ ...input, radius: 200 });
  assert.equal(result.results.length, 0);
  assert.ok(
    result.warnings.some((w) => w.includes("No parking can be confirmed")),
  );
});
