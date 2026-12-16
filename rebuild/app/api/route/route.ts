import { inSeattle, sameStreet, type Point } from "@/lib/parking";
import { inventory } from "@/lib/inventory";
import { routing, coordinates } from "@/lib/routing";
import { inOriginRegion } from "@/lib/places";
export async function POST(request: Request) {
  try {
    const text = await request.text();
    if (text.length > 400) throw new Error("Invalid route");
    const body = JSON.parse(text);
    const valid = (p: unknown): p is Point =>
      Array.isArray(p) &&
      p.length === 2 &&
      p.every((n) => typeof n === "number") &&
      inOriginRegion(p as Point);
    if (!valid(body.origin) || typeof body.blockId !== "string")
      throw new Error("Invalid route");
    const source = await inventory(),
      block = source.blocks.find((b) => b.id === body.blockId);
    if (!block) throw new Error("Unknown block");
    const coords = coordinates([body.origin, block.point]);
    const response = await routing<{
      code: string;
      routes: {
        geometry: { type: string; coordinates: Point[] };
        duration: number;
      }[];
      waypoints: { name: string; distance: number }[];
    }>(`/route/v1/driving/${coords}?overview=full&geometries=geojson`);
    const d = response.data;
    let walkGeometry = null;
    if (valid(body.destination) && inSeattle(body.destination)) {
      try {
        const walk = await routing<{
          routes: { geometry: { type: string; coordinates: Point[] } }[];
          waypoints: { distance: number }[];
        }>(
          `/route/v1/driving/${coordinates([block.point, body.destination])}?overview=full&geometries=geojson`,
          "foot",
        );
        if (walk.data.waypoints?.every((p) => p.distance <= 30))
          walkGeometry = walk.data.routes?.[0]?.geometry ?? null;
      } catch {
        /* A failed walking overlay must not remove the driving route. */
      }
    }
    if (
      d.code !== "Ok" ||
      !d.routes?.[0] ||
      d.waypoints?.[1]?.distance > 50 ||
      !sameStreet(block.street, d.waypoints?.[1]?.name)
    )
      throw new Error("Driving access could not be verified");
    return Response.json(
      {
        geometry: d.routes[0].geometry,
        duration: d.routes[0].duration,
        walkGeometry,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        error:
          "Driving access to this block could not be verified. Check an up-to-date navigation service.",
      },
      { status: 503 },
    );
  }
}
