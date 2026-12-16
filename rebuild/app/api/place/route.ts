import { placeSchema, findPlaces, inOriginRegion } from "@/lib/places";
import { inSeattle, distance } from "@/lib/parking";
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { place: unknown; kind: unknown },
      p = placeSchema.parse(body.place),
      kind = body.kind === "origin" ? "origin" : "destination";
    if (!(kind === "origin" ? inOriginRegion(p.point) : inSeattle(p.point)))
      throw Error("Choose a location in the service area.");
    if (/^\d+\s/.test(p.detail)) {
      const matches = await findPlaces(p.detail, kind),
        match = matches.find((m) => distance(m.point, p.point) < 2000);
      if (!match)
        throw Error(
          "This address could not be verified. Choose another match.",
        );
      return Response.json(
        { place: { ...p, point: match.point } },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      { place: p },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof Error ? e.message : "Could not verify this address.",
      },
      { status: 400 },
    );
  }
}
