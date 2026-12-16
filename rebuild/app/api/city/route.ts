import { inventory } from "@/lib/inventory";
import { cityData } from "@/lib/city";
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams,
    day = p.get("day") || "WKD",
    minute = Number(p.get("minute") ?? 720);
  if (
    !["WKD", "SAT"].includes(day) ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute >= 1440
  )
    return Response.json(
      { error: "Choose a weekday or Saturday and a valid time." },
      { status: 400 },
    );
  try {
    return Response.json(
      cityData(await inventory(), day as "WKD" | "SAT", minute),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "City inventory is unavailable. Please retry." },
      { status: 503 },
    );
  }
}
