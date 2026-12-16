export type Point = [number, number]; // longitude, latitude
export type Period = { start: number; end: number; rate: number };
export type Block = {
  id: string;
  street: string;
  side: string;
  area: string;
  spaces: number;
  limit: number | null;
  peak: string | null;
  override: boolean;
  category: string;
  paths: Point[][];
  point: Point;
  schedules: Record<"WKD" | "SAT" | "SUN", Period[]>;
};
export type Inventory = {
  fetchedAt: string;
  editedAt: string | null;
  source: string;
  excludedRecords: { id: string; reason: string }[];
  blocks: Block[];
};
export const SOURCE =
  "https://services.arcgis.com/ZOyb2t4B0UYuYNYH/ArcGIS/rest/services/Blockface/FeatureServer/1";
export const MAX_AGE = 7 * 86400000;
export const seattle = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function localParts(date: Date) {
  const p = Object.fromEntries(
    seattle.formatToParts(date).map((p) => [p.type, p.value]),
  );
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minute: +p.hour * 60 + +p.minute,
    year: +p.year,
    month: +p.month,
    day: +p.day,
  };
}
export function localInput(date: Date) {
  const p = localParts(date);
  return `${p.date}T${String(Math.floor(p.minute / 60)).padStart(2, "0")}:${String(p.minute % 60).padStart(2, "0")}`;
}
export function parseSeattle(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new Error("Enter a valid date and time.");
  const matches = ["-07:00", "-08:00"]
    .map((offset) => new Date(value + offset))
    .filter((d) => Number.isFinite(+d) && localInput(d) === value);
  if (matches.length !== 1)
    throw new Error(
      "This Seattle time is missing or repeated during a daylight-saving change. Choose another time.",
    );
  return matches[0];
}
export function inSeattle(p: Point) {
  return (
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) &&
    p[0] >= -122.46 &&
    p[0] <= -122.22 &&
    p[1] >= 47.49 &&
    p[1] <= 47.75
  );
}
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const q =
    Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) *
      Math.cos(b[1] * rad) *
      Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(q));
}
export function holiday(date: string) {
  const d = new Date(date + "T12:00:00Z"),
    y = d.getUTCFullYear(),
    m = d.getUTCMonth() + 1,
    n = d.getUTCDate(),
    w = d.getUTCDay();
  const fixed = ["01-01", "06-19", "07-04", "11-11", "12-25"];
  if (fixed.includes(date.slice(5))) return true;
  if (w === 1) {
    const yesterday = new Date(d);
    yesterday.setUTCDate(n - 1);
    if (fixed.includes(yesterday.toISOString().slice(5, 10))) return true;
  }
  return (
    (w === 1 &&
      ((m === 1 && n >= 15 && n <= 21) ||
        (m === 2 && n >= 15 && n <= 21) ||
        (m === 5 && n + 7 > new Date(Date.UTC(y, m, 0)).getUTCDate()) ||
        (m === 9 && n <= 7) ||
        (m === 10 && n >= 8 && n <= 14))) ||
    (m === 11 && w === 4 && n >= 22 && n <= 28)
  );
}
export type Quote = {
  total: number | null;
  reason: string | null;
  segments: {
    start: string;
    end: string;
    rate: number;
    minutes: number;
    cost: number;
  }[];
};
export function quote(
  block: Block,
  arrival: Date,
  stay: number,
  inventory: Pick<Inventory, "fetchedAt" | "editedAt">,
  now = Date.now(),
): Quote {
  const fail = (reason: string): Quote => ({
    total: null,
    reason,
    segments: [],
  });
  if (
    !Number.isFinite(+arrival) ||
    !Number.isInteger(stay) ||
    stay <= 0 ||
    stay > 600
  )
    return fail("Invalid stay");
  if (
    !Number.isFinite(Date.parse(inventory.fetchedAt)) ||
    now - Date.parse(inventory.fetchedAt) > MAX_AGE ||
    !inventory.editedAt ||
    now - Date.parse(inventory.editedAt) > MAX_AGE
  )
    return fail("Rate source is older than 7 days or has no update time");
  if (+arrival > now + 7 * 86400000)
    return fail("Prices are only estimated within the next 7 days");
  if (block.override || block.peak || block.category !== "Paid Parking")
    return fail("Additional curb restrictions need verification");
  if (/uptown/i.test(block.area))
    return fail("Seattle Center event pricing needs verification");
  if (block.limit === null) return fail("Time limit is missing");
  if (stay > block.limit)
    return fail(`Exceeds the published ${block.limit}-minute limit`);
  let total = 0;
  const segments: Quote["segments"] = [];
  for (let i = 0; i < stay; i++) {
    const at = new Date(+arrival + i * 60000),
      p = localParts(at),
      weekday = new Date(p.date + "T12:00Z").getUTCDay();
    if (weekday === 0 || holiday(p.date))
      return fail("Sunday or holiday rules need verification");
    const schedule = block.schedules[weekday === 6 ? "SAT" : "WKD"];
    const rates = schedule.filter(
      (s) => p.minute >= s.start && p.minute < s.end,
    );
    if (rates.length !== 1)
      return fail("Part of the stay is outside a verified rate period");
    const rate = rates[0].rate;
    if (!Number.isFinite(rate) || rate < 0)
      return fail("Rate is missing or invalid");
    total += rate / 60;
    const last = segments.at(-1),
      end = new Date(+at + 60000).toISOString();
    if (last && last.rate === rate) {
      last.end = end;
      last.minutes++;
      last.cost += rate / 60;
    } else
      segments.push({
        start: at.toISOString(),
        end,
        rate,
        minutes: 1,
        cost: rate / 60,
      });
  }
  return {
    total: Math.round(total * 100) / 100,
    reason: null,
    segments: segments.map((s) => ({
      ...s,
      cost: Math.round(s.cost * 100) / 100,
    })),
  };
}
export function normalize(
  features: {
    attributes: Record<string, unknown>;
    geometry?: { paths: number[][][] };
  }[],
): Block[] {
  const seen = new Set<string>();
  return features.map((f) => {
    const a = f.attributes,
      id = String(a.ELMNTKEY),
      paths = f.geometry?.paths as Point[][];
    if (
      !a.ELMNTKEY ||
      seen.has(id) ||
      !paths?.length ||
      !paths[0].length ||
      paths.flat().some((p) => !inSeattle(p))
    )
      throw new Error("Inventory contains duplicate IDs or invalid geometry");
    seen.add(id);
    const schedules = {} as Block["schedules"];
    for (const day of ["WKD", "SAT", "SUN"] as const) {
      schedules[day] = [];
      for (let i = 1; i <= 3; i++) {
        const start = a[`${day}_START${i}`],
          end = a[`${day}_END${i}`],
          rate = a[`${day}_RATE${i}`];
        if (
          typeof start === "number" &&
          typeof end === "number" &&
          typeof rate === "number" &&
          start >= 0 &&
          end >= start &&
          end < 1440 &&
          rate >= 0
        )
          schedules[day].push({ start, end: end + 1, rate });
      }
    }
    const points = paths.flat(),
      point: Point = [
        points.reduce((v, p) => v + p[0], 0) / points.length,
        points.reduce((v, p) => v + p[1], 0) / points.length,
      ];
    return {
      id,
      street: String(a.UNITDESC || "Unnamed block"),
      side: String(a.SIDE || ""),
      area: [a.PAIDAREA, a.SUBAREA].filter(Boolean).join(" · "),
      spaces: Number(a.PAID_SPACES),
      limit:
        typeof a.PARKING_TIME_LIMIT === "number" && a.PARKING_TIME_LIMIT > 0
          ? a.PARKING_TIME_LIMIT
          : null,
      peak: a.PEAK_HOUR ? String(a.PEAK_HOUR) : null,
      override: a.OVERRIDEYN === "Y",
      category: String(a.PARKING_CATEGORY),
      paths,
      point,
      schedules,
    };
  });
}
export async function fetchInventory(): Promise<Inventory> {
  const deadline = AbortSignal.timeout(8000);
  const get = async (url: string) => {
    const r = await fetch(url, {
      signal: deadline,
      headers: { Accept: "application/json" },
    });
    if (!r.ok) throw new Error("City source unavailable");
    const j = (await r.json()) as {
      error?: unknown;
      count: number;
      features: {
        attributes: Record<string, unknown>;
        geometry?: { paths: number[][][] };
      }[];
      editingInfo?: { lastEditDate: number };
    };
    if (j.error) throw new Error("City source error");
    return j;
  };
  const [meta, count] = await Promise.all([
    get(SOURCE + "?f=json"),
    get(SOURCE + "/query?where=PAID_SPACES%3E0&returnCountOnly=true&f=json"),
  ]);
  if (!Number.isInteger(count.count) || count.count < 1 || count.count > 10000)
    throw new Error("Unexpected inventory size");
  const features = [];
  for (let offset = 0; offset < count.count; offset += 1000) {
    const params = new URLSearchParams({
      where: "PAID_SPACES > 0",
      outFields: "*",
      returnGeometry: "true",
      outSR: "4326",
      orderByFields: "OBJECTID",
      resultOffset: String(offset),
      resultRecordCount: "1000",
      f: "json",
    });
    const page = await get(SOURCE + "/query?" + params);
    if (!Array.isArray(page.features) || !page.features.length)
      throw new Error("Incomplete inventory");
    features.push(...page.features);
  }
  if (features.length !== count.count)
    throw new Error("Inventory changed while loading; retry later");
  const excludedRecords = features
    .filter((f) => !f.geometry?.paths?.length)
    .map((f) => ({
      id: String(f.attributes.ELMNTKEY),
      reason: "Missing street geometry",
    }));
  const blocks = normalize(features.filter((f) => f.geometry?.paths?.length));
  if (blocks.some((b) => !Number.isFinite(b.spaces) || b.spaces <= 0))
    throw new Error("Invalid paid-space count");
  return {
    fetchedAt: new Date().toISOString(),
    editedAt: meta.editingInfo?.lastEditDate
      ? new Date(meta.editingInfo.lastEditDate).toISOString()
      : null,
    source: SOURCE,
    excludedRecords,
    blocks,
  };
}

export function sameStreet(expected: string, actual: string) {
  const expand = (s: string) =>
    s
      .toUpperCase()
      .split(" BETWEEN ")[0]
      .replace(/[^A-Z0-9 ]/g, "")
      .replace(
        /\b(AVE|ST|BLVD|RD|DR|PL|CT|WY|N|S|E|W|NE|NW|SE|SW)\b/g,
        (w) =>
          ({
            AVE: "AVENUE",
            ST: "STREET",
            BLVD: "BOULEVARD",
            RD: "ROAD",
            DR: "DRIVE",
            PL: "PLACE",
            CT: "COURT",
            WY: "WAY",
            N: "NORTH",
            S: "SOUTH",
            E: "EAST",
            W: "WEST",
            NE: "NORTHEAST",
            NW: "NORTHWEST",
            SE: "SOUTHEAST",
            SW: "SOUTHWEST",
          })[w] || w,
      )
      .replace(/\s+/g, " ")
      .trim();
  return !!actual && expand(expected) === expand(actual);
}
