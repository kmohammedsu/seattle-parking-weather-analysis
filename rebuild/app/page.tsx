"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  MapPin,
  Navigation,
  ParkingCircle,
  CircleHelp,
  Layers,
  ShieldCheck,
  Clock,
  Check,
  LoaderCircle,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import ParkingMap, { type CurbZone } from "@/components/parking-map";
import { PlaceSearch } from "@/components/place-search";
import type { Place } from "@/lib/places";
import CityWorkspace from "@/components/city-workspace";
import { localInput, type Point, SOURCE } from "@/lib/parking";
import { type PlanInput, type PlanResult } from "@/lib/planner";
const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n,
  );
const time = (s: string | null) =>
  s === null
    ? "Not estimated"
    : new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(s));
const stamp = (s: string | null) =>
  s
    ? new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(s))
    : "Not supplied";
const street = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(" Between ", " · ");
type City = { fetchedAt: string; editedAt: string | null };
function Choice({
  id,
  value,
  onChange,
  children,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="choice">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  );
}
export default function Home() {
  const [tab, setTab] = useState("trip"),
    [origin, setOrigin] = useState<Place | null>(null),
    [destination, setDestination] = useState<Place | null>(null),
    [when, setWhen] = useState(""),
    [mode, setMode] = useState<"departure" | "arrival">("departure"),
    [stay, setStay] = useState("120"),
    [radius, setRadius] = useState("200"),
    [sort, setSort] = useState<"distance" | "price">("distance"),
    [budget, setBudget] = useState("");
  const [plan, setPlan] = useState<PlanResult | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [route, setRoute] = useState<Point[] | null>(null),
    [routeMinutes, setRouteMinutes] = useState<number | null>(null),
    [walkRoute, setWalkRoute] = useState<Point[] | null>(null),
    [zones, setZones] = useState<CurbZone[]>([]),
    [curbStatus, setCurbStatus] = useState(""),
    [routeBusy, setRouteBusy] = useState(false),
    [routeError, setRouteError] = useState(""),
    [city, setCity] = useState<City | null>(null),
    [cityError, setCityError] = useState("");
  const [leaveNow, setLeaveNow] = useState(true);
  const [mapFocus, setMapFocus] = useState<"trip" | "parking">("trip");
  const submitted = useRef<PlanInput | null>(null);
  const requestNumber = useRef(0),
    routeNumber = useRef(0),
    planRef = useRef<PlanResult | null>(null);
  useEffect(() => {
    const d = new Date(Date.now() + 30 * 60000);
    d.setSeconds(0, 0);
    setWhen(localInput(d));
  }, []);
  const loadCity = useCallback(async () => {
    setCityError("");
    try {
      const r = await fetch("/api/city", {
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw Error();
      setCity(await r.json());
    } catch {
      setCityError("The city inventory could not be loaded. Please retry.");
    }
  }, []);
  useEffect(() => {
    if (tab === "sources" && !city) void loadCity();
  }, [tab, city, loadCity]);
  const search = useCallback(async (input: PlanInput) => {
    submitted.current = input;
    setMapFocus("trip");
    const sequence = ++requestNumber.current;
    ++routeNumber.current;
    setBusy(true);
    setError("");
    setPlan(null);
    planRef.current = null;
    setRoute(null);
    setWalkRoute(null);
    setRouteMinutes(null);
    setRouteBusy(false);
    setRouteError("");
    setSelected(null);
    try {
      const r = await fetch("/api/plan", {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const result = (await r.json()) as PlanResult & { error?: string };
      if (!r.ok) throw Error(result.error || "Trip could not be planned.");
      if (sequence !== requestNumber.current) return null;
      setPlan(result);
      planRef.current = result;
      setSelected(result.results[0]?.block.id ?? null);
      return result as PlanResult;
    } catch (e) {
      if (sequence === requestNumber.current)
        setError(e instanceof Error ? e.message : "Trip could not be planned.");
      return null;
    } finally {
      if (sequence === requestNumber.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    setZones([]);
    if (!plan) {
      setCurbStatus("");
      return;
    }
    const abort = new AbortController();
    setCurbStatus("Checking nearby loading zones…");
    fetch(
      `/api/curbs?lon=${plan.destination.point[0]}&lat=${plan.destination.point[1]}&radius=${plan.walkLimit}`,
      { signal: abort.signal },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json() as Promise<{
          zones: CurbZone[];
          partial: boolean;
          checkedAt: string;
        }>;
      })
      .then((d) => {
        setZones(d.zones);
        setCurbStatus(
          `${d.zones.length} mapped loading zones nearby${d.partial ? " · partial coverage" : ""}. Checked ${stamp(d.checkedAt)}.`,
        );
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setCurbStatus(
            "Loading-zone data unavailable. No conclusion can be drawn about their absence.",
          );
      });
    return () => abort.abort();
  }, [plan]);
  useEffect(() => {
    if (
      !plan?.results.length ||
      !window.matchMedia("(max-width: 720px)").matches
    )
      return;
    const frame = requestAnimationFrame(() =>
      document.getElementById("trip-map")?.scrollIntoView({ block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [plan]);
  const select = useCallback(
    (id: string) => {
      if (id === selected) return;
      ++routeNumber.current;
      setSelected(id);
      setRoute(null);
      setWalkRoute(null);
      setRouteMinutes(null);
      setRouteBusy(false);
      setRouteError("");
    },
    [selected],
  );
  const candidate = plan?.results.find((r) => r.block.id === selected);
  useEffect(() => {
    if (selected && plan) void showRoute();
  }, [selected, plan]);
  async function showRoute() {
    if (!candidate || !plan) return;
    const seq = ++routeNumber.current;
    setRouteBusy(true);
    setRouteError("");
    try {
      const r = await fetch("/api/route", {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: plan.origin.point,
          blockId: candidate.block.id,
          destination: plan.destination.point,
        }),
      });
      const d = (await r.json()) as {
        error?: string;
        geometry: { coordinates: Point[] };
        duration: number;
        walkGeometry?: { coordinates: Point[] } | null;
      };
      if (!r.ok) throw Error(d.error);
      if (seq === routeNumber.current) {
        setRoute(d.geometry.coordinates);
        setRouteMinutes(Math.ceil(d.duration / 60));
        setWalkRoute(d.walkGeometry?.coordinates ?? null);
      }
    } catch (e) {
      if (seq === routeNumber.current)
        setRouteError(e instanceof Error ? e.message : "Route unavailable");
    } finally {
      if (seq === routeNumber.current) setRouteBusy(false);
    }
  }
  useEffect(() => {
    const context = (
      document as Document & {
        modelContext?: {
          registerTool: (
            t: unknown,
            o: { signal: AbortSignal },
          ) => void | Promise<void>;
        };
      }
    ).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const tools = [
      {
        name: "read_parking_results",
        description:
          "Read the displayed Seattle parking comparison. Availability is unknown; prices are estimates.",
        inputSchema: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
        annotations: { readOnlyHint: true, untrustedContentHint: true },
        execute: () => ({
          destination: planRef.current?.destination.name ?? null,
          results:
            planRef.current?.results.map((c) => ({
              id: c.block.id,
              street: c.block.street,
              estimatedCost: c.quote.total,
              reason: c.quote.reason,
              availability: c.availability,
            })) ?? [],
        }),
      },
      {
        name: "navigate_parking_workspace",
        description:
          "Open the trip planner, city inventory, or data-method page.",
        inputSchema: {
          type: "object",
          properties: {
            view: { type: "string", enum: ["trip", "city", "sources"] },
          },
          required: ["view"],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false, untrustedContentHint: false },
        execute: async (input: unknown) => {
          if (
            !input ||
            typeof input !== "object" ||
            Object.keys(input).length !== 1 ||
            !("view" in input) ||
            !["trip", "city", "sources"].includes(String(input.view))
          )
            throw Error("Invalid view");
          setTab(String(input.view));
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          return { view: input.view };
        },
      },
    ];
    for (const tool of tools) {
      try {
        void Promise.resolve(
          context.registerTool(tool, { signal: lifecycle.signal }),
        ).catch(() => {});
      } catch {}
    }
    return () => lifecycle.abort();
  }, []);
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-icon">
            <ParkingCircle size={25} />
          </span>
          <strong>
            curbwise<span>SEATTLE</span>
          </strong>
        </a>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="main-tabs">
            <TabsTrigger value="trip">
              <Navigation />
              Plan a trip
            </TabsTrigger>
            <TabsTrigger value="city">
              <Layers />
              City workspace
            </TabsTrigger>
            <TabsTrigger value="sources">
              <ShieldCheck />
              Our data
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <span className="pilot-label">
          Independent pilot <ArrowUpRight size={14} />
        </span>
      </header>
      {tab === "trip" ? (
        <div className={"workspace map-first" + (plan ? " has-trip" : "")}>
          <aside className="trip-panel">
            <details className="trip-settings" open={!plan}>
              <summary>
                {plan ? "Edit trip & preferences" : "Plan your arrival"}
              </summary>
              <div className="panel-intro">
                <div className="eyebrow">A BETTER WAY TO ARRIVE</div>
                <h1>Where are you going?</h1>
                <p>
                  Find nearby street parking and compare the published cost of
                  your stay.
                </p>
              </div>
              <form
                className="trip-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!origin || !destination) {
                    setError(
                      "Choose a matching address for both locations before searching.",
                    );
                    return;
                  }
                  const chosenWhen = leaveNow
                    ? localInput(new Date())
                    : String(new FormData(e.currentTarget).get("when") || when);
                  setWhen(chosenWhen);
                  void search({
                    origin,
                    destination,
                    when: chosenWhen,
                    mode,
                    stay: Number(stay),
                    radius: Number(radius),
                    sort,
                    budget: budget === "" ? null : Number(budget),
                  });
                }}
              >
                <PlaceSearch
                  id="origin"
                  label="Starting from"
                  value={origin}
                  onChange={setOrigin}
                />
                <PlaceSearch
                  id="destination"
                  label="Going to"
                  value={destination}
                  onChange={setDestination}
                />
                <Button
                  type="button"
                  variant="ghost"
                  className="example-trip"
                  onClick={() => {
                    setOrigin({
                      name: "Fremont",
                      detail: "Fremont, Seattle, Washington",
                      point: [-122.352639, 47.657727],
                    });
                    setDestination({
                      name: "Pike Place Market",
                      detail: "85 Pike St, Seattle, Washington",
                      point: [-122.340814546841, 47.608327547837],
                    });
                    setError("");
                  }}
                >
                  Try Fremont → Pike Place Market
                </Button>
                <div className="input-row">
                  <div>
                    <label htmlFor="mode">Trip timing</label>
                    <Choice
                      id="mode"
                      value={leaveNow ? "now" : mode}
                      onChange={(v) => {
                        setLeaveNow(v === "now");
                        setMode(v === "arrival" ? "arrival" : "departure");
                      }}
                    >
                      <SelectItem value="now">Leave now</SelectItem>
                      <SelectItem value="departure">Leave at</SelectItem>
                      <SelectItem value="arrival">Arrive at</SelectItem>
                    </Choice>
                  </div>
                  <div>
                    <label id="stay-label">
                      Length of stay ·{" "}
                      {Number(stay) < 60
                        ? `${stay} min`
                        : `${Number(stay) / 60} hr`}
                    </label>
                    <Slider
                      aria-labelledby="stay-label"
                      min={15}
                      max={600}
                      step={15}
                      value={[Number(stay)]}
                      onValueChange={(v) => setStay(String(v[0]))}
                      className="my-4"
                    />
                    <div className="flex gap-2 flex-wrap">
                      {[15, 60, 120].map((v) => (
                        <Button
                          type="button"
                          key={v}
                          size="sm"
                          variant={Number(stay) === v ? "default" : "outline"}
                          onClick={() => setStay(String(v))}
                        >
                          {v < 60 ? `${v} min` : `${v / 60} hr`}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
                {!leaveNow && (
                  <>
                    <label htmlFor="when">
                      {mode === "departure" ? "Departure" : "Arrival"} · Seattle
                      time
                    </label>
                    <Input
                      required
                      type="datetime-local"
                      id="when"
                      name="when"
                      onInput={(e) => setWhen(e.currentTarget.value)}
                      value={when}
                      onChange={(e) => setWhen(e.target.value)}
                    />
                  </>
                )}
                <div className="input-row">
                  <div>
                    <label id="walk-label">Maximum walk · {radius} m</label>
                    <Slider
                      aria-labelledby="walk-label"
                      min={50}
                      max={1500}
                      step={50}
                      value={[Number(radius)]}
                      onValueChange={(v) => setRadius(String(v[0]))}
                      className="my-4"
                    />
                    <div className="flex gap-2 flex-wrap">
                      {[100, 200, 400, 800].map((v) => (
                        <Button
                          type="button"
                          key={v}
                          size="sm"
                          variant={Number(radius) === v ? "default" : "outline"}
                          onClick={() => setRadius(String(v))}
                        >
                          {v} m
                        </Button>
                      ))}
                    </div>
                    <p className="form-message">
                      About {Math.ceil(Number(radius) / 60)} min at a gentle
                      pace. Choose what works for you; hills, crossings and
                      accessibility may change the walk.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="budget">Stay budget ($)</label>
                    <Input
                      id="budget"
                      type="number"
                      min="0"
                      max="200"
                      step="0.50"
                      placeholder="Any price"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                    />
                  </div>
                </div>
                <Button
                  className="find-button"
                  disabled={busy || !when || !origin || !destination}
                  type="submit"
                >
                  {busy ? "Comparing your options…" : "Find parking"}
                  {busy ? (
                    <LoaderCircle size={18} className="spin" />
                  ) : (
                    <ArrowRight size={18} />
                  )}
                </Button>
              </form>
            </details>
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            {plan?.routingStatus === "unavailable" && (
              <div className="recovery-panel" role="status">
                <strong>Parking found. Travel time is unavailable.</strong>
                <p>
                  Choose your expected arrival to compare full-stay prices. No
                  arrival time has been guessed.
                </p>
                <label htmlFor="recovery-arrival">Arrival · Seattle time</label>
                <Input
                  id="recovery-arrival"
                  onInput={(e) => setWhen(e.currentTarget.value)}
                  type="datetime-local"
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                />
                <Button
                  onClick={() => {
                    if (submitted.current) {
                      setMode("arrival");
                      setLeaveNow(false);
                      void search({
                        ...submitted.current,
                        mode: "arrival",
                        when,
                      });
                    }
                  }}
                >
                  Calculate for this arrival
                </Button>
              </div>
            )}
            {!plan && !busy && (
              <div className="empty-state">
                <CircleHelp size={20} />
                <div>
                  <strong>A price you can inspect.</strong>
                  <p>
                    Search to see the rate breakdown and published time limit.
                    Empty spaces are not measured.
                  </p>
                </div>
              </div>
            )}
            {busy && (
              <div className="loading-state" role="status">
                <LoaderCircle className="spin" />
                <p>Checking locations, travel time, and city rate schedules…</p>
              </div>
            )}
            {plan && (
              <>
                <a className="route-jump" href="#trip-map">
                  View driving route & map ↓
                </a>
                <div id="parking-results" className="results-header">
                  <h2>{plan.results.length} nearby options</h2>
                  <Choice
                    id="sort"
                    value={sort}
                    onChange={(v) => {
                      setSort(v as typeof sort);
                      if (submitted.current)
                        void search({
                          ...submitted.current,
                          sort: v as typeof sort,
                        });
                    }}
                  >
                    <SelectItem value="distance">Closest first</SelectItem>
                    <SelectItem value="price">Lowest cost</SelectItem>
                  </Choice>
                </div>
                <p className="result-context">
                  <strong>
                    {plan.mode === "arrival" ? "Arrival" : "Departure"}:{" "}
                    {stamp(plan.requestedAt)} PT · {plan.stay} minute stay.
                  </strong>
                  <br />
                  Checked {plan.checked} of {plan.nearby} mapped block sides in
                  your search area. Maximum walk: {plan.walkLimit} m.
                </p>
                {!plan.results.length && (
                  <div className="empty-state">
                    <p>
                      No matching parking within your preferences. Increase your
                      maximum walk, choose a shorter stay, or remove the budget.
                    </p>
                  </div>
                )}
                {plan.results.map((c, i) => (
                  <button
                    type="button"
                    className={
                      "parking-card " +
                      (selected === c.block.id ? "selected" : "")
                    }
                    key={c.block.id}
                    onClick={() => select(c.block.id)}
                    aria-pressed={selected === c.block.id}
                  >
                    <div className="parking-top">
                      <span className="result-number">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="parking-type">
                        STREET PARKING · {c.block.side} SIDE
                      </span>
                      {selected === c.block.id ? (
                        <Check size={17} />
                      ) : (
                        <ArrowUpRight size={17} />
                      )}
                    </div>
                    <h3>{street(c.block.street)}</h3>
                    <p>
                      {c.block.area} ·{" "}
                      {c.walkMeters === null
                        ? `${c.distance} m straight-line · walk unverified`
                        : `${c.walkMeters} m walk · about ${c.walkMinutes} min`}
                    </p>
                    <div className="card-bottom">
                      <span className="price">
                        {c.quote.total === null
                          ? "Needs checking"
                          : money(c.quote.total)}
                        <small>
                          {c.quote.total === null ? "" : " estimated total"}
                        </small>
                      </span>
                    </div>
                    <p className="published-rate">
                      Published weekday rates:{" "}
                      {c.block.schedules.WKD.length
                        ? `${money(Math.min(...c.block.schedules.WKD.map((p) => p.rate)))}–${money(Math.max(...c.block.schedules.WKD.map((p) => p.rate)))}`
                        : "Not supplied"}
                    </p>
                    <p className="published-rate">
                      {c.block.limit}-minute posted limit · fits your{" "}
                      {plan.stay}-minute stay
                    </p>
                    <p className="quote-reason">
                      {c.quote.reason ||
                        `${c.block.limit}-minute limit · arrive ${time(c.arrival)}`}
                    </p>
                    <div className="availability-line">
                      <CircleHelp size={14} /> Availability unknown
                    </div>
                  </button>
                ))}
                <details className="curb-notice">
                  <summary>
                    Drop-off & loading areas · {zones.length} mapped
                  </summary>
                  <p>{curbStatus}</p>
                  <p>
                    Orange curbs on the map are separate from parking. Passenger
                    loading, deliveries and commercial loading have different
                    rules. A recorded time limit does not make a loading zone
                    ordinary parking.
                  </p>
                  {zones.slice(0, 12).map((z) => (
                    <p key={z.id}>
                      <strong>{z.label.toLowerCase()}</strong> · {z.distance} m
                      straight-line
                      <br />
                      {z.recordedLimit
                        ? `Inventory lists ${z.recordedLimit} min; `
                        : "Time limit not supplied; "}
                      active hours and permission need sign verification.
                    </p>
                  ))}
                  <a
                    href="https://seattle.gov/transportation/projects-and-programs/programs/parking-program/parking-regulations/load-zones"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Seattle loading-zone rules ↗
                  </a>
                  <p>
                    Parking results represent block sides, not individual bays.
                    Use a signed parking bay; avoid orange loading segments.
                  </p>
                </details>
                <p className="form-message">
                  {plan.unpriced} of {plan.checked} checks lacked a full-stay
                  estimate.
                  {plan.excluded > 0
                    ? ` ${plan.excluded} options excluded by budget.`
                    : ""}{" "}
                  {plan.limitExcluded} blocks excluded by parking type or
                  missing/short time limits. {plan.walkExcluded} exceed your
                  walking limit. Walking times use 60 m/min, not a measured
                  personal pace.
                </p>
              </>
            )}
          </aside>
          <section
            id="trip-map"
            className="map-stage"
            aria-label="Seattle parking map"
          >
            <div className="trip-map-canvas">
              <ParkingMap
                plan={plan}
                selected={selected}
                onSelect={select}
                route={route}
                walkRoute={walkRoute}
                zones={zones}
                focus={mapFocus}
              />
              <div className="map-heading">
                <span className="map-heading-icon">
                  <MapPin size={20} />
                </span>
                <div>
                  <strong>
                    {plan?.destination.name ??
                      "Your destination, less guesswork."}
                  </strong>
                  <span>
                    {plan
                      ? "Official street-side parking inventory"
                      : "Seattle, Washington"}
                  </span>
                </div>
              </div>
              <div className="map-controls">
                <ToggleGroup
                  type="single"
                  value={mapFocus}
                  onValueChange={(v) => {
                    if (v) setMapFocus(v as "trip" | "parking");
                  }}
                  aria-label="Map view"
                >
                  <ToggleGroupItem value="trip">Full trip</ToggleGroupItem>
                  <ToggleGroupItem value="parking">
                    Near parking
                  </ToggleGroupItem>
                </ToggleGroup>
                <div className="map-legend">
                  <span className="drive-key">Drive</span>
                  <span className="walk-key">Walk</span>
                  <span className="load-key">Loading only</span>
                </div>
              </div>
            </div>
            {candidate ? (
              <div className="map-detail">
                <div className="detail-heading">
                  <a className="eyebrow" href="#parking-results">
                    BACK TO PARKING OPTIONS ↑
                  </a>
                  <span>
                    {candidate.walkMeters === null
                      ? "Walking route unverified"
                      : `${candidate.walkMeters} m walk · ~${candidate.walkMinutes} min`}
                  </span>
                </div>
                <h2>{street(candidate.block.street)}</h2>
                <div className="journey-strip">
                  <span>
                    <b>A</b> {plan?.origin.name}
                  </span>
                  <span>
                    → <b>P</b> Parking
                  </span>
                  <span>
                    ⇢ <b>B</b> Destination
                  </span>
                </div>
                <div className="detail-metrics">
                  <div>
                    <small>Estimated stay</small>
                    <strong>
                      {candidate.quote.total === null
                        ? "Unverified"
                        : money(candidate.quote.total)}
                    </strong>
                  </div>
                  <div>
                    <small>Walk to destination</small>
                    <strong>
                      {candidate.walkMeters} m · ~{candidate.walkMinutes} min
                    </strong>
                  </div>
                  <div>
                    <small>Drive estimate</small>
                    <strong>
                      {routeMinutes !== null
                        ? `${routeMinutes} min`
                        : candidate.driveMinutes === null
                          ? "Unavailable"
                          : `${candidate.driveMinutes} min`}
                    </strong>
                  </div>
                  <div>
                    <small>Parking limit</small>
                    <strong>{candidate.block.limit} min</strong>
                  </div>
                </div>
                <p className="arrival-note">
                  Parking arrival {time(candidate.arrival)} · {plan?.stay}{" "}
                  minute stay
                </p>
                <details className="price-details">
                  <summary>Price breakdown & restrictions</summary>
                  {candidate.quote.segments.length > 0 ? (
                    <div className="rate-breakdown">
                      {candidate.quote.segments.map((s) => (
                        <div key={s.start}>
                          <span>
                            {time(s.start)}–{time(s.end)} · {money(s.rate)}/hr
                          </span>
                          <strong>{money(s.cost)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="detail-warning">
                      {candidate.quote.reason}. Verify the signs before choosing
                      this block.
                    </p>
                  )}
                </details>
                <div className="detail-actions">
                  <Button
                    onClick={showRoute}
                    disabled={routeBusy}
                    variant="outline"
                  >
                    {routeBusy ? (
                      <LoaderCircle className="spin" />
                    ) : (
                      <Navigation size={16} />
                    )}
                    {route ? "Refresh driving route" : "Show driving route"}
                  </Button>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${plan?.origin.point[1]},${plan?.origin.point[0]}&destination=${candidate.block.point[1]},${candidate.block.point[0]}&travelmode=driving`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Google Maps <ExternalLink size={14} />
                  </a>
                  <a
                    href={`https://maps.apple.com/?saddr=${plan?.origin.point[1]},${plan?.origin.point[0]}&daddr=${candidate.block.point[1]},${candidate.block.point[0]}&dirflg=d`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Apple Maps <ExternalLink size={14} />
                  </a>
                </div>
                <p className="navigation-note">
                  Navigate to parking with your preferred app. Its route may
                  differ.
                </p>
                {routeBusy && (
                  <p role="status">Loading the drive to this parking block…</p>
                )}
                {route && (
                  <p className="form-message">
                    Blue: drive to the block.{" "}
                    {walkRoute
                      ? "Green dashed: walk to destination."
                      : "Walking overlay unavailable."}{" "}
                    Orange: loading areas, not parking.
                  </p>
                )}
                {routeError && (
                  <p role="alert" className="error-message">
                    {routeError}
                  </p>
                )}
                <p className="detail-footnote">
                  Availability unknown · Published space count is not a vacancy
                  count. Check posted signs for temporary restrictions.
                  Estimates exclude payment-service fees.
                </p>
                <p className="source-timestamp">
                  SDOT updated {stamp(plan?.editedAt ?? null)} · checked{" "}
                  {stamp(plan?.fetchedAt ?? null)}
                </p>
              </div>
            ) : (
              <div className="map-note">
                <ShieldCheck size={20} />
                <div>
                  <strong>Know what the data can tell you.</strong>
                  <p>
                    Official prices. Clear limits. No invented availability.
                  </p>
                </div>
              </div>
            )}
          </section>
          {plan && (
            <div className="trip-summary">
              <Clock size={16} />
              <span>
                {plan.origin.name} → {plan.destination.name}.{" "}
                {plan.warnings.join(" ") || "Arrival time supplied by you."}{" "}
                Source: {plan.delivery}.
              </span>
            </div>
          )}
        </div>
      ) : (
        <section className="content-page">
          <div className="content-header">
            <div>
              <div className="eyebrow">
                {tab === "city"
                  ? "A CLEARER PICTURE OF THE CURB"
                  : "TRANSPARENCY BY DESIGN"}
              </div>
              <h1>
                {tab === "city"
                  ? "Seattle’s parking, in context."
                  : "Trust starts with the source."}
              </h1>
              <p>
                {tab === "city"
                  ? "Inspect published paid-parking supply and the gaps that need attention."
                  : "See what is measured, what is estimated, and what still needs evidence."}
              </p>
            </div>
          </div>
          {tab === "sources" && cityError && (
            <div className="error-message" role="alert">
              {cityError}{" "}
              <Button variant="outline" onClick={loadCity}>
                Retry
              </Button>
            </div>
          )}
          {tab === "city" ? (
            <CityWorkspace />
          ) : (
            <>
              <div className="trust-grid">
                <article>
                  <span className="trust-label">
                    <Check size={16} />
                    PUBLISHED
                  </span>
                  <h2>Where parking is, and its rates.</h2>
                  <p>
                    Street-side geometry, paid-space counts, time limits, and
                    time-of-day rates come from Seattle’s Blockface inventory.
                    The entire stay is priced minute by minute across published
                    periods.
                  </p>
                  <a href={SOURCE} target="_blank" rel="noreferrer">
                    Explore SDOT’s source <ArrowUpRight size={15} />
                  </a>
                </article>
                <article>
                  <span className="trust-label">
                    <Clock size={16} />
                    ESTIMATED
                  </span>
                  <h2>When you might arrive.</h2>
                  <p>
                    Esri provides address matches you select. FOSSGIS / OSRM
                    estimates a driving time to each candidate block, without
                    live traffic. Distance to your destination is straight-line
                    distance; walking access is not verified.
                  </p>
                  <a
                    href="https://project-osrm.org/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    About routing <ArrowUpRight size={15} />
                  </a>
                </article>
                <article>
                  <span className="trust-label unknown">
                    <CircleHelp size={16} />
                    UNKNOWN
                  </span>
                  <h2>Whether a space is empty.</h2>
                  <p>
                    There is no connected, validated live occupancy source.
                    Payment transactions do not count every parked vehicle. We
                    show no vacancy counts, probabilities, or accuracy claims.
                  </p>
                  <a
                    href="https://www.seattle.gov/transportation/projects-and-programs/programs/parking-program/maps-and-data"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Seattle’s parking data <ArrowUpRight size={15} />
                  </a>
                </article>
              </div>
              <div className="method-grid">
                <article>
                  <h2>How an estimate earns its place</h2>
                  <ol>
                    <li>Use a uniquely identified, mapped street side.</li>
                    <li>
                      Match the arrival and full stay to an explicit rate
                      schedule.
                    </li>
                    <li>Respect the published time limit.</li>
                    <li>
                      Withhold a total for holidays, Sundays, Uptown event
                      areas, peak-hour rules, other special restrictions, and
                      missing periods.
                    </li>
                    <li>
                      Withhold rates when the source update or retrieval is over
                      seven days old. Refresh the official inventory after six
                      hours when the app is used.
                    </li>
                  </ol>
                  <p>
                    Posted signs take precedence. Overnight rules, temporary
                    closures, accessible spaces, garages, reservations, permits,
                    and payment fees are outside this pilot’s coverage.
                  </p>
                  <a
                    href="https://www.seattle.gov/transportation/projects-and-programs/programs/parking-program/paid-parking-information/free-parking-days"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Sunday and holiday guidance ↗
                  </a>
                </article>
                <article>
                  <h2>What a reliable availability model needs</h2>
                  <p>
                    The target is the chance of finding a legal space near your
                    destination at arrival. Before a model can be offered, it
                    needs observed occupancy labels, data arriving on time, and
                    evaluation on future days and unseen blocks.
                  </p>
                  <ul>
                    <li>Compare against a simple time-of-week baseline.</li>
                    <li>
                      Measure probability calibration, errors, and coverage by
                      neighborhood and forecast horizon.
                    </li>
                    <li>
                      Test weather and event signals only when they improve
                      held-out performance.
                    </li>
                    <li>
                      Run a monitored field pilot and stop predictions when
                      inputs become stale.
                    </li>
                  </ul>
                  <p className="model-status">
                    Model status: not trained or validated. This release
                    establishes the data and trip-planning foundation.
                  </p>
                </article>
              </div>
              <p className="provider-attribution">
                Routing © OpenStreetMap contributors, powered by FOSSGIS /
                OSRM.{" "}
                <a
                  href="https://www.openstreetmap.org/fixthemap"
                  target="_blank"
                  rel="noreferrer"
                >
                  Report a map issue ↗
                </a>
              </p>
              <div className="privacy-note">
                <h2>Independent, and clear about privacy.</h2>
                <p>
                  Curbwise is an independent prototype, not an official City of
                  Seattle service. This app does not save trip searches in a
                  database. Locations are sent to Esri for geocoding,
                  coordinates to FOSSGIS / OSRM for routing, and map requests to
                  OpenStreetMap. These providers and the hosting service may
                  maintain operational logs. Avoid entering sensitive locations.
                </p>
                <p>
                  Last inventory check: {stamp(city?.fetchedAt ?? null)}. Source
                  update: {stamp(city?.editedAt ?? null)}.
                </p>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}
