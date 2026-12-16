import { inventory } from "@/lib/inventory";
import { cityData } from "@/lib/city";
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams,
    day = p.get("day") || "WKD",
    minute = Number(p.get("minute") ?? 720),
    q = (p.get("q") || "").toLowerCase(),
    area = p.get("area") || "all",
    issue = p.get("issue") || "all",
    selected = p.getAll("selected");
  if (
    !["WKD", "SAT"].includes(day) ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute >= 1440 ||
    q.length > 180 ||
    selected.length > 3
  )
    return Response.json({ error: "Invalid export filters" }, { status: 400 });
  const data = cityData(await inventory(), day as "WKD" | "SAT", minute);
  const rows = data.blocks.filter((b) =>
    p.get("view") === "blocks"
      ? (area === "all" || b.area === area) &&
        (issue === "all" ||
          (issue === "missing"
            ? b.issues.some((i) => i.startsWith("Missing"))
            : b.issues.includes(issue))) &&
        `${b.street} ${b.area} ${b.id}`.toLowerCase().includes(q)
      : !selected.length || selected.includes(b.area),
  );
  const cell = (value: unknown) => {
    let s = String(value ?? "");
    if (/^[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const csv = [
    [
      "Block ID",
      "Street",
      "Side",
      "Area",
      "Paid spaces (not vacancies)",
      "Selected hourly rate USD",
      "Time limit minutes",
      "Rule checks",
      "Day type",
      "Minute of day",
      "Source updated",
    ],
    ...rows.map((b) => [
      b.id,
      b.street,
      b.side,
      b.area,
      b.spaces,
      b.rate,
      b.limit,
      b.issues.join("; "),
      data.day,
      data.minute,
      data.editedAt,
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="curbwise-filtered-blocks.csv"',
      "Cache-Control": "no-store",
    },
  });
}
