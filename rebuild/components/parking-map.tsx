"use client";
import { useEffect, useRef, useState } from "react";
import type * as L from "leaflet";
import type { PlanResult } from "@/lib/planner";
import type { Point } from "@/lib/parking";
export type CurbZone = {
  id: string;
  type: string;
  label: string;
  paths: Point[][];
  distance: number;
  recordedLimit: string;
  special: boolean;
};
export default function ParkingMap({
  plan,
  selected,
  onSelect,
  route,
  walkRoute,
  zones,
  focus,
}: {
  plan: PlanResult | null;
  selected: string | null;
  onSelect: (id: string) => void;
  route: Point[] | null;
  walkRoute: Point[] | null;
  zones: CurbZone[];
  focus: "trip" | "parking";
}) {
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    layers = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false),
    [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver;
    import("leaflet")
      .then((L) => {
        if (disposed || !host.current) return;
        map.current = L.map(host.current, { zoomControl: false }).setView(
          [47.612, -122.337],
          14,
        );
        L.control.zoom({ position: "bottomright" }).addTo(map.current);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        })
          .on("tileerror", () => setError(true))
          .addTo(map.current);
        layers.current = L.layerGroup().addTo(map.current);
        observer = new ResizeObserver(() => map.current?.invalidateSize());
        observer.observe(host.current);
        setReady(true);
      })
      .catch(() => setError(true));
    return () => {
      disposed = true;
      observer?.disconnect();
      map.current?.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    if (!ready || !map.current || !layers.current) return;
    let disposed = false;
    import("leaflet").then((L) => {
      if (disposed || !layers.current || !map.current) return;
      const label = (text: string) => {
        const el = document.createElement("span");
        el.textContent = text;
        return el;
      };
      const layer = layers.current;
      layer.clearLayers();
      const latlng = (p: Point): L.LatLngTuple => [p[1], p[0]];
      if (!plan) return;
      const endpoint = (point: Point, letter: string, text: string) =>
        L.marker(latlng(point), {
          icon: L.divIcon({
            className: "journey-marker",
            html: `<span>${letter}</span>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          }),
          zIndexOffset: 1500,
        })
          .bindTooltip(label(text))
          .addTo(layer);
      endpoint(
        plan.destination.point,
        "B",
        "Destination: " + plan.destination.name,
      );
      endpoint(plan.origin.point, "A", "Start: " + plan.origin.name);
      for (const [i, c] of plan.results.entries()) {
        const active = c.block.id === selected;
        for (const path of c.block.paths)
          L.polyline(path.map(latlng), {
            color: active ? "#254c5a" : "#6b7f8a",
            weight: active ? 8 : 4,
            opacity: active ? 1 : 0.55,
          }).addTo(layer);
        L.marker(latlng(c.block.point), {
          icon: L.divIcon({
            className: "parking-marker" + (active ? " active" : ""),
            html: `<span>${i + 1}</span>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16],
          }),
        })
          .on("click", () => onSelect(c.block.id))
          .bindTooltip(label(c.block.street))
          .addTo(layer);
      }
      for (const z of zones)
        for (const path of z.paths)
          L.polyline(path.map(latlng), {
            color: "#c45b18",
            weight: 7,
            opacity: 0.9,
          })
            .bindTooltip(label(z.label + " · loading only; check signs"))
            .addTo(layer);
      if (walkRoute?.length) {
        L.polyline(walkRoute.map(latlng), {
          color: "#fff",
          weight: 8,
          opacity: 1,
        }).addTo(layer);
        L.polyline(walkRoute.map(latlng), {
          color: "#078348",
          weight: 5,
          dashArray: "5 6",
        }).addTo(layer);
      }
      if (route?.length) {
        L.polyline(route.map(latlng), {
          color: "#fff",
          weight: 10,
          opacity: 0.95,
        }).addTo(layer);
        L.polyline(route.map(latlng), {
          color: "#2167db",
          weight: 6,
          opacity: 1,
        }).addTo(layer);
      }
      if (focus === "trip" && route?.length) {
        map.current.fitBounds(
          L.latLngBounds(
            [...route, ...(walkRoute ?? []), plan.destination.point].map(
              latlng,
            ),
          ),
          {
            paddingTopLeft: [35, 100],
            paddingBottomRight: [35, 70],
            maxZoom: 16,
          },
        );
      } else {
        const active = plan.results.find((c) => c.block.id === selected);
        const bounds = L.latLngBounds([
          latlng(plan.destination.point),
          ...(focus === "parking" && active
            ? [latlng(active.block.point), ...(walkRoute ?? []).map(latlng)]
            : plan.results.map((c) => latlng(c.block.point))),
        ]);
        map.current.fitBounds(bounds, {
          paddingTopLeft: [40, 100],
          paddingBottomRight: [40, 70],
          maxZoom: 18,
        });
      }
    });
    return () => {
      disposed = true;
    };
  }, [ready, plan, selected, onSelect, route, walkRoute, zones, focus]);
  return (
    <>
      <div
        className="leaflet-host"
        ref={host}
        aria-label="Street parking map"
      />
      {error && (
        <div className="map-error">
          Some map tiles are unavailable. The parking list still works.
        </div>
      )}
    </>
  );
}
