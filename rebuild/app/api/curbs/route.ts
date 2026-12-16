import { distance, inSeattle, type Point } from "@/lib/parking";
export const CURB_SOURCE =
  "https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Curb_Space_Categories/FeatureServer/6";
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const point: Point = [Number(q.get("lon")), Number(q.get("lat"))];
  const radius = Number(q.get("radius"));
  if (
    !inSeattle(point) ||
    !Number.isFinite(radius) ||
    radius < 50 ||
    radius > 1500
  )
    return Response.json({ error: "Invalid destination" }, { status: 400 });
  try {
    const params = new URLSearchParams({
      f: "json",
      where:
        "CURRENT_STATUS = 'INSVC' AND (CATEGORY = 'LOAD' OR SPACETYPE LIKE '%PLZ%' OR SPACETYPE = 'PS-LUL')",
      geometry: point.join(","),
      geometryType: "esriGeometryPoint",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      distance: String(radius),
      units: "esriSRUnit_Meter",
      outSR: "4326",
      outFields:
        "SPACEKEY,SPACETYPE,SPACETYPEDESC,TIME_LIMIT,OVERRIDEYN,OVERRIDECOMMENT",
      returnGeometry: "true",
      resultRecordCount: "1000",
    });
    const r = await fetch(CURB_SOURCE + "/query?" + params, {
      signal: AbortSignal.timeout(8000),
    });
    const data = (await r.json()) as {
      error?: unknown;
      exceededTransferLimit?: boolean;
      features?: {
        attributes: Record<string, unknown>;
        geometry?: { paths: Point[][] };
      }[];
    };
    if (!r.ok || data.error || !data.features) throw Error();
    const zones = data.features
      .flatMap((f) => {
        const paths = f.geometry?.paths?.filter(
          (p) => p.length > 1 && p.every(inSeattle),
        );
        if (!paths?.length) return [];
        const p = paths[0][0];
        return [
          {
            id: String(f.attributes.SPACEKEY),
            type: String(f.attributes.SPACETYPE),
            label: String(f.attributes.SPACETYPEDESC),
            paths,
            distance: Math.round(distance(point, p)),
            recordedLimit: String(f.attributes.TIME_LIMIT ?? "").trim(),
            special: f.attributes.OVERRIDEYN === "Y",
          },
        ];
      })
      .sort((a, b) => a.distance - b.distance);
    return Response.json(
      {
        zones,
        checkedAt: new Date().toISOString(),
        partial: !!data.exceededTransferLimit,
        source: CURB_SOURCE,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Loading-zone data could not be checked. Use posted signs." },
      { status: 503 },
    );
  }
}
