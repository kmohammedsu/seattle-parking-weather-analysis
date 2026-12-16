import { z } from "zod";
import { inSeattle, distance, type Point } from "./parking";
export type Place = { name: string; detail: string; point: Point };
export const placeSchema = z.object({
  name: z.string().min(1).max(240),
  detail: z.string().max(300).default(""),
  point: z.tuple([z.number().finite(), z.number().finite()]),
});
export function inOriginRegion(p: Point) {
  return p[0] >= -123.5 && p[0] <= -121 && p[1] >= 46.5 && p[1] <= 49;
}
type Hit = {
  address: string;
  score: number;
  location: { x: number; y: number };
  attributes?: {
    Place_addr?: string;
    LongLabel?: string;
    Addr_type?: string;
    City?: string;
  };
};
export function placeCandidates(
  hits: Hit[],
  kind: "origin" | "destination",
): Place[] {
  const results: Place[] = [];
  for (const h of hits) {
    const point: Point = [h.location?.x, h.location?.y];
    if (
      h.score < 75 ||
      !(kind === "destination" ? inSeattle(point) : inOriginRegion(point))
    )
      continue;
    if (
      kind === "destination" &&
      h.attributes?.City &&
      !/^(city of )?seattle$/i.test(h.attributes.City)
    )
      continue;
    const item = {
      name: h.address,
      detail: h.attributes?.Place_addr || h.attributes?.LongLabel || h.address,
      point,
    };
    if (
      results.some(
        (p) => p.name === item.name && distance(p.point, item.point) < 80,
      )
    )
      continue;
    results.push(item);
  }
  return results.slice(0, 8);
}
export async function findPlaces(
  query: string,
  kind: "origin" | "destination",
): Promise<Place[]> {
  const params = new URLSearchParams({
    SingleLine: query,
    outFields: "Match_addr,Place_addr,LongLabel,Addr_type,City",
    maxLocations: "10",
    f: "json",
    countryCode: "USA",
    searchExtent:
      kind === "destination"
        ? "-122.46,47.49,-122.22,47.75"
        : "-123.5,46.5,-121,49",
  });
  const r = await fetch(
    "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?" +
      params,
    {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    },
  );
  if (!r.ok)
    throw Error(
      "Address search is temporarily unavailable. Try again in a moment.",
    );
  const data = (await r.json()) as { candidates?: Hit[]; error?: unknown };
  if (data.error || !Array.isArray(data.candidates))
    throw Error("The address service could not complete this search.");
  return placeCandidates(data.candidates, kind);
}
