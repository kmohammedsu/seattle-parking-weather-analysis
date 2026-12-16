import { z } from "zod";
import {
  inSeattle,
  parseSeattle,
  distance,
  quote,
  sameStreet,
  type Point,
  type Block,
  type Quote,
} from "./parking";
import { inventory } from "./inventory";
import { placeSchema, inOriginRegion, type Place } from "./places";
import { routing, coordinates } from "./routing";
export type { Place } from "./places";
export const planSchema = z
  .object({
    origin: placeSchema,
    destination: placeSchema,
    when: z.string().max(20),
    mode: z.enum(["departure", "arrival"]),
    stay: z.number().int().min(15).max(600),
    radius: z.number().int().min(50).max(1500),
    sort: z.enum(["distance", "price"]),
    budget: z.number().min(0).max(200).nullable(),
  })
  .strict();
export type PlanInput = z.infer<typeof planSchema>;

export type Candidate = {
  block: Block;
  distance: number;
  walkMeters: number | null;
  walkMinutes: number | null;
  arrival: string | null;
  driveMinutes: number | null;
  quote: Quote;
  availability: "unknown";
};
export type PlanResult = {
  origin: Place;
  destination: Place;
  results: Candidate[];
  checked: number;
  nearby: number;
  unpriced: number;
  excluded: number;
  limitExcluded: number;
  fetchedAt: string;
  editedAt: string | null;
  delivery: string;
  mode: string;
  warnings: string[];
  routingStatus: "available" | "unavailable" | "not-requested";
  routeProvider: string | null;
  requestedAt: string;
  stay: number;
  walkLimit: number;
  walkExcluded: number;
};
export async function plan(raw: unknown): Promise<PlanResult> {
  const input = planSchema.parse(raw),
    when = parseSeattle(input.when),
    now = Date.now();
  if (+when < now - 15 * 60000 || +when > now + 7 * 86400000)
    throw new Error("Choose a time from now through the next 7 days.");
  if (
    !inOriginRegion(input.origin.point) ||
    !inSeattle(input.destination.point)
  )
    throw Error(
      "Choose an origin in the Puget Sound region and a destination in Seattle.",
    );
  const { origin, destination } = input;
  const source = await inventory();
  const nearby = source.blocks
    .map((block) => ({
      block,
      distance: distance(block.point, destination.point),
    }))
    .filter((b) => b.distance <= input.radius)
    .sort((a, b) => a.distance - b.distance);
  const eligible = nearby.filter(
    (b) =>
      b.block.category === "Paid Parking" &&
      b.block.limit !== null &&
      b.block.limit >= input.stay,
  );
  const limitExcluded = nearby.length - eligible.length;
  const shortlist = eligible.slice(0, 40);
  const warnings: string[] = [];
  let walking: (number | null)[] = shortlist.map(() => null);
  if (shortlist.length) {
    try {
      const response = await routing<{
        distances: (number | null)[][];
        sources: { distance: number }[];
        destinations: { distance: number }[];
      }>(
        `/table/v1/driving/${coordinates([...shortlist.map((b) => b.block.point), destination.point])}?sources=${shortlist.map((_, i) => i).join(";")}&destinations=${shortlist.length}&annotations=distance`,
        "foot",
      );
      walking = shortlist.map((b, i) => {
        const meters = response.data.distances?.[i]?.[0];
        const start = response.data.sources?.[i]?.distance;
        const end = response.data.destinations?.[0]?.distance;
        return typeof meters === "number" &&
          Number.isFinite(meters) &&
          meters >= 0 &&
          typeof start === "number" &&
          start <= 30 &&
          typeof end === "number" &&
          end <= 30
          ? Math.ceil(Math.max(b.distance, meters + start + end))
          : null;
      });
    } catch {
      warnings.push(
        "Walking routes are unavailable. No parking can be confirmed within your walking limit. Retry when the service is available.",
      );
    }
  }
  if (walking.some((m) => m === null) && !warnings.length)
    warnings.push(
      "Some pedestrian routes could not be verified and were excluded from matching parking.",
    );
  const walkExcluded = walking.filter(
    (m) => m !== null && m > input.radius,
  ).length;
  const selected = shortlist
    .map((b, i) => ({ ...b, walkMeters: walking[i] }))
    .filter((b) => b.walkMeters !== null && b.walkMeters <= input.radius);

  let durations: (number | null)[] = selected.map(() => null);
  let routingStatus: PlanResult["routingStatus"] =
    input.mode === "arrival" ? "not-requested" : "unavailable";
  let routeProvider: string | null = null;
  if (input.mode === "departure" && selected.length) {
    try {
      const coords = coordinates([
        origin.point,
        ...selected.map((b) => b.block.point),
      ]);
      const response = await routing<{
        code: string;
        durations: (number | null)[][];
        destinations: { name: string; distance: number }[];
      }>(
        "/table/v1/driving/" +
          coords +
          "?sources=0&destinations=" +
          selected.map((_, i) => i + 1).join(";") +
          "&annotations=duration",
      );
      const data = response.data;
      routeProvider = response.provider;
      if (data.code !== "Ok" || data.durations?.[0]?.length !== selected.length)
        throw new Error("No routes");
      routingStatus = "available";
      durations = data.durations[0].map((v: unknown, i: number) =>
        typeof v === "number" &&
        Number.isFinite(v) &&
        v >= 0 &&
        data.destinations?.[i]?.distance <= 50 &&
        sameStreet(selected[i].block.street, data.destinations[i].name)
          ? v
          : null,
      );
    } catch {
      warnings.push(
        "Driving times could not be loaded. Nearby parking is still shown. Set an arrival time to calculate full-stay prices.",
      );
    }
    if (routingStatus === "available")
      warnings.push(
        "Driving times use typical road speeds, without live traffic. Allow extra time to find a space.",
      );
  }
  if (routingStatus === "unavailable" && input.budget !== null)
    warnings.push(
      "Budget filtering is paused until an arrival time is supplied.",
    );
  let unpriced = 0,
    excluded = 0;
  const results = selected
    .map(({ block, distance, walkMeters }, i) => {
      const seconds = durations[i],
        driveMinutes = seconds === null ? null : Math.ceil(seconds / 60),
        arrival = new Date(
          +when +
            (input.mode === "departure" ? (driveMinutes ?? 0) * 60000 : 0),
        );
      const q =
        input.mode === "departure" && driveMinutes === null
          ? {
              total: null,
              reason:
                routingStatus === "unavailable"
                  ? "Set an arrival time for a stay estimate"
                  : "Driving access to this street could not be verified",
              segments: [],
            }
          : quote(block, arrival, input.stay, source, now);
      if (q.total === null) unpriced++;
      return {
        block,
        distance: Math.round(distance),
        walkMeters,
        walkMinutes:
          walkMeters === null ? null : Math.max(1, Math.ceil(walkMeters / 60)),
        arrival:
          input.mode === "departure" && driveMinutes === null
            ? null
            : arrival.toISOString(),
        driveMinutes,
        quote: q,
        availability: "unknown" as const,
      };
    })
    .filter((c) => {
      if (
        routingStatus !== "unavailable" &&
        input.budget !== null &&
        (c.quote.total === null || c.quote.total > input.budget)
      ) {
        excluded++;
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.walkMeters === null && b.walkMeters !== null) return 1;
      if (a.walkMeters !== null && b.walkMeters === null) return -1;
      return input.sort === "price"
        ? (a.quote.total ?? Infinity) - (b.quote.total ?? Infinity) ||
            a.distance - b.distance
        : (a.walkMeters ?? a.distance) - (b.walkMeters ?? b.distance);
    })
    .slice(0, 12);
  return {
    origin,
    destination,
    results,
    checked: selected.length,
    nearby: nearby.length,
    unpriced,
    excluded,
    limitExcluded,
    fetchedAt: source.fetchedAt,
    editedAt: source.editedAt,
    delivery: source.delivery,
    mode: input.mode,
    warnings,
    routingStatus,
    routeProvider,
    requestedAt: when.toISOString(),
    stay: input.stay,
    walkLimit: input.radius,
    walkExcluded,
  };
}
