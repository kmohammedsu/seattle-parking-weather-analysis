import type { Point } from "./parking";
const PROVIDERS = [
  {
    base: "https://routing.openstreetmap.de/routed-car",
    name: "FOSSGIS / OSRM",
  },
  { base: "https://router.project-osrm.org", name: "OSRM demo" },
];
let nextRequestAt = 0;
export async function routing<T>(
  path: string,
  profile: "car" | "foot" = "car",
): Promise<{ data: T; provider: string }> {
  const providers =
    profile === "foot"
      ? [
          {
            base: "https://routing.openstreetmap.de/routed-foot",
            name: "FOSSGIS / OSRM walking",
          },
        ]
      : PROVIDERS;
  for (const p of providers) {
    try {
      if (p.name.startsWith("FOSSGIS")) {
        const now = performance.now(),
          wait = Math.max(0, nextRequestAt - now);
        if (wait > 2500) continue;
        nextRequestAt = now + wait + 1100;
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      }
      const r = await fetch(p.base + path, {
        signal: AbortSignal.timeout(6000),
        headers: {
          Accept: "application/json",
          "User-Agent":
            "SeattleCurbwise/0.2 (https://seattle-curbwise.emkaymoin.chatgpt.site)",
        },
      });
      if (!r.ok) continue;
      const data = (await r.json()) as T & { code?: string };
      if (data.code !== "Ok") continue;
      return { data, provider: p.name };
    } catch {
      /* Provider failure must not erase the parking inventory. */
    }
  }
  throw Error("Driving-time services are unavailable");
}
export const coordinates = (points: Point[]) =>
  points.map((p) => p.map((v) => v.toFixed(6)).join(",")).join(";");
