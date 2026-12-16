"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  RefreshCw,
  ArrowDownUp,
  ArrowRight,
  SlidersHorizontal,
  MapPin,
  Search,
  ShieldCheck,
  LoaderCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import CityMap from "./city-map";
import type { CityData, CityArea } from "@/lib/city";
const money = (n: number | null) => (n === null ? "—" : `$${n.toFixed(2)}`);
const stamp = (s: string | null) =>
  s
    ? new Date(s).toLocaleString("en-US", {
        timeZone: "America/Los_Angeles",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Not supplied";
function Choice({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: [string, string][];
}) {
  return (
    <div>
      <label>{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
export default function CityWorkspace() {
  const [data, setData] = useState<CityData | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [day, setDay] = useState("WKD"),
    [minute, setMinute] = useState("720"),
    [query, setQuery] = useState(""),
    [view, setView] = useState("overview"),
    [selected, setSelected] = useState<string[]>([]),
    [areaFilter, setAreaFilter] = useState("all"),
    [issue, setIssue] = useState("all"),
    [sort, setSort] = useState<"area" | "spaces" | "weightedRate" | "review">(
      "spaces",
    ),
    [page, setPage] = useState(0),
    [focused, setFocused] = useState<string | null>(null),
    [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/city?day=${day}&minute=${minute}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    })
      .then(async (r) => {
        const d = (await r.json()) as CityData & { error?: string };
        if (!r.ok) throw Error(d.error);
        if (!Array.isArray(d.blocks) || !Array.isArray(d.areas))
          throw Error("Inventory response is incomplete.");
        setData(d);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error ? e.message : "Could not load inventory.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [day, minute, reload]);
  useEffect(() => setPage(0), [query, areaFilter, issue, view]);
  const areas = useMemo(
    () =>
      data?.areas
        .filter((a) => a.area.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) =>
          sort === "area"
            ? a.area.localeCompare(b.area)
            : (b[sort] ?? -1) - (a[sort] ?? -1),
        ) ?? [],
    [data, query, sort],
  );
  const scope = useMemo(
    () =>
      data?.blocks.filter(
        (b) => !selected.length || selected.includes(b.area),
      ) ?? [],
    [data, selected],
  );
  const rows = useMemo(
    () =>
      data?.blocks.filter(
        (b) =>
          (areaFilter === "all" || b.area === areaFilter) &&
          (issue === "all" ||
            (issue === "missing"
              ? b.issues.some((i) => i.startsWith("Missing"))
              : b.issues.includes(issue))) &&
          `${b.street} ${b.area} ${b.id}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ) ?? [],
    [data, areaFilter, issue, query],
  );
  const mapBlocks = useMemo(
    () => (view === "overview" ? scope : rows),
    [view, scope, rows],
  );
  const inspect = useCallback((id: string) => {
    setFocused(id);
    setView("blocks");
    setIssue("all");
    setQuery(id);
    setAreaFilter("all");
    setPage(0);
  }, []);
  const chosen = data?.areas.filter((a) => selected.includes(a.area)) ?? [];
  const totalSpaces = scope.reduce((v, b) => v + b.spaces, 0),
    priced = scope.filter((b) => b.rate !== null),
    pricedSpaces = priced.reduce((v, b) => v + b.spaces, 0),
    weighted = pricedSpaces
      ? priced.reduce((v, b) => v + b.spaces * b.rate!, 0) / pricedSpaces
      : null;
  function toggle(area: string) {
    setSelected((v) =>
      v.includes(area)
        ? v.filter((a) => a !== area)
        : v.length < 3
          ? [...v, area]
          : v,
    );
  }
  function exportRows() {
    if (!data) return;
    const params = new URLSearchParams({
      day: data.day,
      minute: String(data.minute),
      view,
      q: query,
      area: areaFilter,
      issue,
    });
    selected.forEach((area) => params.append("selected", area));
    const anchor = document.createElement("a");
    anchor.href = "/api/city/export?" + params;
    anchor.download = "curbwise-filtered-blocks.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }
  const focusedBlock = data?.blocks.find((b) => b.id === focused);
  return (
    <div className="city-workbench">
      <div className="city-controls">
        <div className="scenario-controls">
          <SlidersHorizontal size={19} />
          <Choice
            label="Day type"
            value={day}
            onChange={setDay}
            items={[
              ["WKD", "Weekday"],
              ["SAT", "Saturday"],
            ]}
          />
          <Choice
            label="Published schedule at"
            value={minute}
            onChange={setMinute}
            items={[
              ["540", "9:00 AM"],
              ["720", "12:00 PM"],
              ["900", "3:00 PM"],
              ["1080", "6:00 PM"],
              ["1200", "8:00 PM"],
            ]}
          />
        </div>
        <div className="city-actions">
          <Button
            variant="outline"
            onClick={() => setReload((v) => v + 1)}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? "spin" : ""} />
            Refresh
          </Button>
          <Button
            variant="outline"
            onClick={exportRows}
            disabled={!data || loading}
          >
            <Download size={16} />
            Export this view
          </Button>
        </div>
      </div>
      <p className="scenario-note">
        Compare published schedules, not live occupancy. Sunday, holiday, and
        event exceptions need separate review.
      </p>
      {error && (
        <div role="alert" className="error-message">
          {error} {data ? "Showing the last loaded view." : ""}
          <Button variant="ghost" onClick={() => setReload((v) => v + 1)}>
            Retry
          </Button>
        </div>
      )}
      {loading && (
        <p className="city-loading" role="status">
          <LoaderCircle className="spin" size={17} />
          Updating official inventory…
        </p>
      )}
      {data && (
        <>
          <div className="scope-heading">
            <span>
              {selected.length
                ? `${selected.length} selected areas`
                : "All paid parking areas"}
            </span>
            {selected.length > 0 && (
              <Button variant="ghost" onClick={() => setSelected([])}>
                Clear comparison
              </Button>
            )}
            <span className={data.stale ? "status-stale" : "status-fresh"}>
              {data.stale ? "Source needs refresh" : "Recent source"} ·{" "}
              {stamp(data.editedAt)} PT
            </span>
          </div>
          <div className="stats">
            <article>
              <span>Published paid spaces</span>
              <strong>{totalSpaces.toLocaleString()}</strong>
              <small>
                Across {scope.length.toLocaleString()} mapped block sides
              </small>
            </article>
            <article>
              <span>Weighted hourly rate</span>
              <strong>{money(weighted)}</strong>
              <small>Weighted by paid spaces with a rate at this time</small>
            </article>
            <article>
              <span>Rate coverage at this time</span>
              <strong>
                {totalSpaces
                  ? Math.round((pricedSpaces / totalSpaces) * 100)
                  : 0}
                %
              </strong>
              <small>
                {pricedSpaces.toLocaleString()} spaces in an explicit paid
                period
              </small>
            </article>
            <article>
              <span>Blocks needing rule review</span>
              <strong>{scope.filter((b) => b.issues.length).length}</strong>
              <small>Includes special rules, not just missing data</small>
            </article>
          </div>
          <Tabs value={view} onValueChange={setView}>
            <TabsList>
              <TabsTrigger value="overview">Compare areas</TabsTrigger>
              <TabsTrigger value="blocks">Inspect blocks</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="city-exploration">
            <article className="city-map-panel">
              <div className="panel-title">
                <h2>
                  {view === "overview"
                    ? "Published rates on the map"
                    : "Filtered street sides"}
                </h2>
                <span>{mapBlocks.length} blocks</span>
              </div>
              <CityMap blocks={mapBlocks} onInspect={inspect} />
              <div className="map-legend">
                <span>
                  <i style={{ background: "#698946" }} />
                  Up to $2
                </span>
                <span>
                  <i style={{ background: "#338a9b" }} />
                  $2–5
                </span>
                <span>
                  <i style={{ background: "#324c85" }} />
                  Above $5
                </span>
                <span>
                  <i style={{ background: "#83929a" }} />
                  No paid period
                </span>
              </div>
              <p>Click a street side to inspect its record.</p>
            </article>
            <article className="city-analysis-panel">
              <div className="panel-title">
                <h2>
                  {selected.length
                    ? "Selected area comparison"
                    : "Areas with the most paid spaces"}
                </h2>
              </div>
              <ChartContainer
                className="city-chart"
                config={{
                  spaces: { label: "Published spaces", color: "#345868" },
                }}
              >
                <BarChart
                  accessibilityLayer
                  data={(selected.length
                    ? chosen
                    : [...areas].sort((a, b) => b.spaces - a.spaces).slice(0, 7)
                  ).map((a) => ({ name: a.area, spaces: a.spaces }))}
                  layout="vertical"
                  margin={{ left: 0, right: 15, top: 10, bottom: 0 }}
                >
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                  <XAxis type="number" tickLine={false} axisLine={false} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={130}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 12 }}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar
                    dataKey="spaces"
                    fill="var(--color-spaces)"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={25}
                  />
                </BarChart>
              </ChartContainer>
              <p>
                Supply describes the published inventory. It does not show
                availability or demand.
              </p>
            </article>
          </div>
          {chosen.length > 0 && (
            <div className="comparison-cards">
              {chosen.map((a) => (
                <article key={a.area}>
                  <h3>{a.area}</h3>
                  <dl>
                    <div>
                      <dt>Paid spaces</dt>
                      <dd>{a.spaces}</dd>
                    </div>
                    <div>
                      <dt>Weighted hourly rate</dt>
                      <dd>{money(a.weightedRate)}</dd>
                    </div>
                    <div>
                      <dt>Hourly range</dt>
                      <dd>
                        {money(a.min)}–{money(a.max)}
                      </dd>
                    </div>
                    <div>
                      <dt>Missing data</dt>
                      <dd>{a.missing} blocks</dd>
                    </div>
                  </dl>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setAreaFilter(a.area);
                      setQuery("");
                      setView("blocks");
                    }}
                  >
                    Inspect area <ArrowRight size={14} />
                  </Button>
                </article>
              ))}
            </div>
          )}
          <div className="table-toolbar">
            <div>
              <h2>
                {view === "overview"
                  ? "Compare up to three areas"
                  : "Inspect the source records"}
              </h2>
              <p>
                {view === "overview"
                  ? "Select areas to update the map, totals, and comparison."
                  : `${rows.length} matching street sides. Special rules are shown separately from missing fields.`}
              </p>
            </div>
            <Input
              aria-label={
                view === "overview" ? "Search parking areas" : "Search blocks"
              }
              placeholder={
                view === "overview"
                  ? "Find an area…"
                  : "Street, area, or block ID…"
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {view === "overview" ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Compare</TableHead>
                  {(["area", "spaces", "weightedRate", "review"] as const).map(
                    (key, i) => (
                      <TableHead key={key}>
                        <button
                          className="table-sort"
                          onClick={() => setSort(key)}
                        >
                          {
                            [
                              "Parking area",
                              "Paid spaces",
                              "Weighted $ / hour",
                              "Rule review",
                            ][i]
                          }
                          <ArrowDownUp size={13} />
                        </button>
                      </TableHead>
                    ),
                  )}
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {areas.map((a) => (
                  <TableRow key={a.area}>
                    <TableCell>
                      <Checkbox
                        aria-label={`Compare ${a.area}`}
                        checked={selected.includes(a.area)}
                        disabled={
                          selected.length >= 3 && !selected.includes(a.area)
                        }
                        onCheckedChange={() => toggle(a.area)}
                      />
                    </TableCell>
                    <TableCell className="area-name">
                      {a.area}
                      <small>{a.blocks} mapped block sides</small>
                    </TableCell>
                    <TableCell>{a.spaces.toLocaleString()}</TableCell>
                    <TableCell>{money(a.weightedRate)}</TableCell>
                    <TableCell>
                      {a.review} blocks
                      {a.missing > 0 && (
                        <small>{a.missing} missing fields</small>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Inspect ${a.area}`}
                        onClick={() => {
                          setAreaFilter(a.area);
                          setQuery("");
                          setIssue("all");
                          setView("blocks");
                        }}
                      >
                        Inspect <ArrowRight size={14} />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!areas.length && (
                  <TableRow>
                    <TableCell colSpan={6}>
                      No areas match this search.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          ) : (
            <>
              <div className="inspector-filters">
                <Choice
                  label="Area"
                  value={areaFilter}
                  onChange={setAreaFilter}
                  items={[
                    ["all", "All areas"],
                    ...data.areas.map(
                      (a) => [a.area, a.area] as [string, string],
                    ),
                  ]}
                />
                <Choice
                  label="Review reason"
                  value={issue}
                  onChange={setIssue}
                  items={[
                    ["all", "All records"],
                    ["missing", "Missing fields"],
                    ["Peak-hour restriction", "Peak-hour restriction"],
                    ["Event pricing", "Event pricing"],
                    ["Special parking category", "Special parking category"],
                    ["Local override", "Local override"],
                  ]}
                />
                <Button
                  variant="ghost"
                  onClick={() => {
                    setAreaFilter("all");
                    setIssue("all");
                    setQuery("");
                    setFocused(null);
                  }}
                >
                  Reset filters
                </Button>
              </div>
              {focusedBlock && (
                <div className="record-focus">
                  <MapPin size={18} />
                  <div>
                    <strong>
                      Block {focusedBlock.id} · {focusedBlock.street}
                    </strong>
                    <p>
                      {focusedBlock.side} side · {focusedBlock.area} ·{" "}
                      {focusedBlock.issues.join(" · ") ||
                        "No special rule flags in this record"}
                    </p>
                  </div>
                </div>
              )}
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      "Block / street",
                      "Side",
                      "Paid spaces",
                      "Rate / hour",
                      "Time limit",
                      "Rule checks",
                    ].map((s) => (
                      <TableHead key={s}>{s}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.slice(page * 25, (page + 1) * 25).map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="block-street">
                        <strong>{b.street}</strong>
                        <small>
                          #{b.id} · {b.area}
                        </small>
                      </TableCell>
                      <TableCell>{b.side}</TableCell>
                      <TableCell>{b.spaces}</TableCell>
                      <TableCell>{money(b.rate)}</TableCell>
                      <TableCell>
                        {b.limit === null ? "Missing" : `${b.limit} min`}
                      </TableCell>
                      <TableCell>
                        {b.issues.length
                          ? b.issues.map((i) => (
                              <span
                                className={
                                  "issue-chip " +
                                  (i.startsWith("Missing") ? "missing" : "")
                                }
                                key={i}
                              >
                                {i}
                              </span>
                            ))
                          : "No flags"}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!rows.length && (
                    <TableRow>
                      <TableCell colSpan={6}>
                        No blocks match these filters. Reset filters to broaden
                        the view.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <div className="pagination">
                <span>
                  {rows.length
                    ? `${page * 25 + 1}–${Math.min((page + 1) * 25, rows.length)} of ${rows.length}`
                    : "0 records"}
                </span>
                <Button
                  variant="outline"
                  disabled={page === 0}
                  onClick={() => setPage((v) => v - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={(page + 1) * 25 >= rows.length}
                  onClick={() => setPage((v) => v + 1)}
                >
                  Next
                </Button>
              </div>
            </>
          )}
          <div className="quality-summary">
            <ShieldCheck size={22} />
            <div>
              <h2>What still needs verification</h2>
              <p>
                {data.excludedRecords.length} records lack geometry and are
                excluded from the map.{" "}
                {data.areas.reduce((v, a) => v + a.missing, 0)} mapped blocks
                have missing fields. Live occupancy coverage is 0%; no demand or
                policy-impact conclusions can be drawn from this inventory
                alone.
              </p>
              {data.excludedRecords.length > 0 && (
                <p>
                  Excluded record IDs:{" "}
                  {data.excludedRecords.map((r) => r.id).join(", ")}.
                </p>
              )}
              <p>
                Retrieved {stamp(data.fetchedAt)} PT · {data.delivery}.{" "}
                <a
                  href="https://services.arcgis.com/ZOyb2t4B0UYuYNYH/ArcGIS/rest/services/Blockface/FeatureServer/1"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open SDOT source ↗
                </a>
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
