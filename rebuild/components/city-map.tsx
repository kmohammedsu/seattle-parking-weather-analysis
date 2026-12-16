"use client";
import { useEffect, useRef } from "react";
import type * as L from "leaflet";
import type { CityBlock } from "@/lib/city";
const color = (rate: number | null) =>
  rate === null
    ? "#83929a"
    : rate <= 2
      ? "#698946"
      : rate <= 5
        ? "#338a9b"
        : "#324c85";
export default function CityMap({
  blocks,
  onInspect,
}: {
  blocks: CityBlock[];
  onInspect: (id: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null);
  useEffect(() => {
    let dead = false;
    let observer: ResizeObserver;
    import("leaflet").then((L) => {
      if (dead || !root.current) return;
      const m = L.map(root.current, { scrollWheelZoom: false }).setView(
        [47.63, -122.335],
        12,
      );
      map.current = m;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(m);
      const bounds: L.LatLngTuple[] = [];
      for (const b of blocks) {
        for (const path of b.paths) {
          const points = path.map((p) => [p[1], p[0]] as L.LatLngTuple);
          bounds.push(...points);
          const text = document.createElement("span");
          text.textContent = `${b.street} · ${b.rate === null ? "No rate for selected time" : `$${b.rate.toFixed(2)}/hr`}`;
          L.polyline(points, { color: color(b.rate), weight: 4, opacity: 0.9 })
            .bindTooltip(text)
            .on("click", () => onInspect(b.id))
            .addTo(m);
        }
      }
      if (bounds.length)
        m.fitBounds(bounds, { padding: [25, 25], maxZoom: 16 });
      observer = new ResizeObserver(() => m.invalidateSize());
      observer.observe(root.current);
    });
    return () => {
      dead = true;
      observer?.disconnect();
      map.current?.remove();
      map.current = null;
    };
  }, [blocks, onInspect]);
  return (
    <div
      className="city-map"
      ref={root}
      aria-label="Map of published parking rates for the selected areas"
    />
  );
}
