import { findPlaces } from "@/lib/places";
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams,
    q = p.get("q")?.trim() || "",
    kind = p.get("kind") === "origin" ? "origin" : "destination";
  if (q.length < 3 || q.length > 180)
    return Response.json(
      { error: "Enter at least 3 characters, up to 180." },
      { status: 400 },
    );
  try {
    return Response.json(
      { places: await findPlaces(q, kind) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof Error ? e.message : "Address search is unavailable.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
