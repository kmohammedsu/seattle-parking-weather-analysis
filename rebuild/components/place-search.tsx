"use client";
import { useEffect, useRef, useState } from "react";
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
} from "@/components/ui/combobox";
import { MapPin, Check, LoaderCircle } from "lucide-react";
import type { Place } from "@/lib/places";
export function PlaceSearch({
  id,
  label,
  value,
  onChange,
}: {
  id: "origin" | "destination";
  label: string;
  value: Place | null;
  onChange: (p: Place | null) => void;
}) {
  const [choice, setChoice] = useState<Place | null>(value);
  const [text, setText] = useState(value?.name || ""),
    [items, setItems] = useState<Place[]>([]),
    [busy, setBusy] = useState(false),
    [resolving, setResolving] = useState(false),
    [error, setError] = useState(""),
    [open, setOpen] = useState(false);
  const sequence = useRef(0),
    resolveSequence = useRef(0);
  useEffect(() => {
    if (value) {
      setText(value.name);
      setChoice(value);
    }
  }, [value]);
  useEffect(() => {
    const version = ++sequence.current;
    const controller = new AbortController();
    if (text.trim().length < 3 || choice?.name === text) {
      setItems([]);
      setBusy(false);
      return () => controller.abort();
    }
    setBusy(true);
    setError("");
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(
          `/api/places?q=${encodeURIComponent(text.trim())}&kind=${id}`,
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        const body = (await r.json()) as { places?: Place[]; error?: string };
        if (!r.ok) throw Error(body.error);
        if (version !== sequence.current) return;
        setItems(body.places || []);
        if (!body.places?.length)
          setError("No matches here. Try a street address or add the city.");
      } catch (e) {
        if (!controller.signal.aborted && version === sequence.current)
          setError(e instanceof Error ? e.message : "Search unavailable.");
      } finally {
        if (version === sequence.current) setBusy(false);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, choice, id]);
  async function choose(p: Place | null) {
    const seq = ++resolveSequence.current;
    if (!p) {
      setChoice(null);
      onChange(null);
      return;
    }
    setChoice(p);
    setText(p.name);
    setOpen(false);
    setResolving(true);
    setError("");
    onChange(null);
    try {
      const r = await fetch("/api/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ place: p, kind: id }),
        signal: AbortSignal.timeout(10000),
      });
      const body = (await r.json()) as { place: Place; error?: string };
      if (!r.ok) throw Error(body.error);
      if (seq === resolveSequence.current) {
        onChange(body.place);
        setText(body.place.name);
      }
    } catch (e) {
      if (seq === resolveSequence.current)
        setError(
          e instanceof Error ? e.message : "Unable to verify this address.",
        );
    } finally {
      if (seq === resolveSequence.current) setResolving(false);
    }
  }
  return (
    <div className="place-search">
      <label htmlFor={id}>{label}</label>
      <Combobox<Place>
        items={items}
        filter={null}
        value={choice}
        inputValue={text}
        open={open}
        onOpenChange={setOpen}
        itemToStringLabel={(p) => p.name}
        isItemEqualToValue={(a, b) =>
          a.name === b.name &&
          a.point[0] === b.point[0] &&
          a.point[1] === b.point[1]
        }
        onInputValueChange={(next, details) => {
          if (details.reason === "input-change") {
            setText(next);
            setChoice(null);
            ++resolveSequence.current;
            setResolving(false);
            onChange(null);
            setOpen(true);
          }
        }}
        onValueChange={(p) => void choose(p)}
      >
        <ComboboxInput
          id={id}
          placeholder={
            id === "origin"
              ? "Address, landmark, or neighborhood"
              : "Where in Seattle are you going?"
          }
          autoComplete="off"
          maxLength={180}
          showTrigger={false}
          aria-describedby={`${id}-help`}
        />
        <ComboboxContent className="place-options">
          <div className="place-search-status" role="status">
            {busy
              ? "Searching addresses…"
              : error || "Choose the exact place and address"}
          </div>
          <ComboboxList>
            {(p: Place) => (
              <ComboboxItem key={p.name + p.point.join(",")} value={p}>
                <MapPin size={17} />
                <span>
                  <strong>{p.name}</strong>
                  <small>{p.detail}</small>
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <p
        className={"place-help " + (value ? "confirmed" : "")}
        id={`${id}-help`}
      >
        {value ? (
          <>
            <Check size={13} />
            {value.detail}
          </>
        ) : resolving ? (
          <>
            <LoaderCircle className="spin" size={13} />
            Verifying the street address…
          </>
        ) : busy ? (
          <>
            <LoaderCircle className="spin" size={13} />
            Searching…
          </>
        ) : (
          error || "Type 3+ characters, then choose a match."
        )}
      </p>
    </div>
  );
}
