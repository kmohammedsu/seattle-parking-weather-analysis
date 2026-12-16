import { MAX_AGE, type Inventory, type Block, type Point } from "./parking";
export type CityBlock = {
  id: string;
  street: string;
  side: string;
  area: string;
  spaces: number;
  limit: number | null;
  rate: number | null;
  issues: string[];
  point: Point;
  paths: Point[][];
};
export type CityArea = {
  area: string;
  blocks: number;
  spaces: number;
  pricedSpaces: number;
  weightedRate: number | null;
  min: number | null;
  max: number | null;
  review: number;
  missing: number;
};
export type CityData = {
  fetchedAt: string;
  editedAt: string | null;
  delivery: string;
  stale: boolean;
  excludedRecords: Inventory["excludedRecords"];
  day: "WKD" | "SAT";
  minute: number;
  blocks: CityBlock[];
  areas: CityArea[];
};
export function blockIssues(b: Block) {
  const issues: string[] = [];
  if (b.limit === null) issues.push("Missing time limit");
  if (!b.schedules.WKD.length) issues.push("Missing weekday rates");
  if (b.peak) issues.push("Peak-hour restriction");
  if (b.override) issues.push("Local override");
  if (/uptown/i.test(b.area)) issues.push("Event pricing");
  if (b.category !== "Paid Parking") issues.push("Special parking category");
  return issues;
}
export function cityData(
  s: Inventory & { delivery: string },
  day: "WKD" | "SAT",
  minute: number,
  now = Date.now(),
): CityData {
  const blocks = s.blocks.map((b) => {
    const periods = b.schedules[day].filter(
      (p) => minute >= p.start && minute < p.end,
    );
    return {
      id: b.id,
      street: b.street,
      side: b.side,
      area: b.area || "Unassigned",
      spaces: b.spaces,
      limit: b.limit,
      rate: periods.length === 1 ? periods[0].rate : null,
      issues: blockIssues(b),
      point: b.point,
      paths: b.paths,
    };
  });
  const names = [...new Set(blocks.map((b) => b.area))];
  const areas = names
    .map((area) => {
      const rows = blocks.filter((b) => b.area === area),
        priced = rows.filter((b) => b.rate !== null),
        spaces = rows.reduce((v, b) => v + b.spaces, 0),
        pricedSpaces = priced.reduce((v, b) => v + b.spaces, 0);
      return {
        area,
        blocks: rows.length,
        spaces,
        pricedSpaces,
        weightedRate: pricedSpaces
          ? priced.reduce((v, b) => v + b.spaces * b.rate!, 0) / pricedSpaces
          : null,
        min: priced.length ? Math.min(...priced.map((b) => b.rate!)) : null,
        max: priced.length ? Math.max(...priced.map((b) => b.rate!)) : null,
        review: rows.filter((b) => b.issues.length).length,
        missing: rows.filter((b) =>
          b.issues.some((i) => i.startsWith("Missing")),
        ).length,
      };
    })
    .sort((a, b) => a.area.localeCompare(b.area));
  return {
    fetchedAt: s.fetchedAt,
    editedAt: s.editedAt,
    delivery: s.delivery,
    stale:
      !s.editedAt ||
      !Number.isFinite(Date.parse(s.editedAt)) ||
      now - Date.parse(s.editedAt) > MAX_AGE ||
      now - Date.parse(s.fetchedAt) > MAX_AGE,
    excludedRecords: s.excludedRecords,
    day,
    minute,
    blocks,
    areas,
  };
}
