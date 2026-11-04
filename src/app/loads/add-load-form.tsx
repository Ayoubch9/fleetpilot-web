"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import SmartLoadImport from "./smart-load-import";
import LoadStopsEditor from "./load-stops-editor";
import {
  createEmptyLoadStop,
  legacyLoadEndpoints,
  LoadStop,
  validateLoadStops,
} from "@/lib/load-stops";
import {
  isUsZipCode,
  normalizeUsLocationOrZip,
  validateLoadMiles,
} from "@/lib/load-domain";

type Truck = {
  id: string;
  unit_number: string;
  make: string | null;
  model: string | null;
};

type Draft = {
  loadNumber: string;
  referenceNumber: string;
  broker: string;
  rate: string;
};

function emptyRoute(): LoadStop[] {
  return [
    { ...createEmptyLoadStop("PICKUP"), id: "new-pickup" },
    { ...createEmptyLoadStop("DELIVERY"), id: "new-delivery" },
  ];
}

function routeMileageKey(stops: LoadStop[]) {
  return JSON.stringify(stops.map((stop) => [
    stop.location.trim(),
    (stop.zipCode || "").trim(),
  ]));
}

function routeLocationsAreReady(stops: LoadStop[]) {
  return stops.length >= 2 && stops.every((stop) => {
    const location = normalizeUsLocationOrZip(stop.location);
    const zipCode = (stop.zipCode || "").trim();
    return location.ok && (!zipCode || isUsZipCode(zipCode));
  });
}

export default function AddLoadForm({ trucks }: { trucks: Truck[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [routeMileageBusy, setRouteMileageBusy] = useState(false);
  const [routeMileageNotice, setRouteMileageNotice] = useState("");
  const [loadedMiles, setLoadedMiles] = useState("");
  const [mode, setMode] = useState<"manual" | "telegram">("manual");
  const [detailsVisible, setDetailsVisible] = useState(true);
  const [smartImportSignal, setSmartImportSignal] = useState(0);
  const [draft, setDraft] = useState<Draft>({
    loadNumber: "",
    referenceNumber: "",
    broker: "",
    rate: "",
  });
  const [routeStops, setRouteStops] = useState<LoadStop[]>(emptyRoute);
  const routeStopsRef = useRef(routeStops);
  const calculatedRouteKeyRef = useRef("");
  const routeCalculationIdRef = useRef(0);


useEffect(() => {
  function openAddLoad(event: Event) {
    const custom = event as CustomEvent<{ mode?: "add" | "import" }>;
    const nextMode =
      custom.detail?.mode === "import" ? "telegram" : "manual";

    setMode(nextMode);
    setOpen(true);
    setError("");
    setDetailsVisible(nextMode === "manual");

    if (nextMode === "telegram") {
      setSmartImportSignal((value) => value + 1);
    }

    window.setTimeout(() => {
      document
        .getElementById("add-load")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }

  window.addEventListener("fleetpilot:open-add-load", openAddLoad);
  return () =>
    window.removeEventListener("fleetpilot:open-add-load", openAddLoad);
}, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const rate = Number(form.get("rate")) || 0;
    const mileage = validateLoadMiles(
      form.get("loaded_miles"),
      form.get("deadhead_miles")
    );
    const normalizedStops = routeStops.map((stop) => ({
      ...stop,
      location: normalizeUsLocationOrZip(stop.location),
    }));
    const invalidStopIndex = normalizedStops.findIndex((stop) => !stop.location.ok);
    if (invalidStopIndex >= 0) {
      setError(
        `Stop ${invalidStopIndex + 1}: enter a five-digit ZIP code or a valid U.S. city and state.`
      );
      setSaving(false);
      return;
    }
    const effectiveStops = normalizedStops.map((stop) => ({
      ...stop,
      location: stop.location.ok ? stop.location.value : "",
    }));
    const stopError = validateLoadStops(effectiveStops);
    const pickup = normalizeUsLocationOrZip(effectiveStops[0]?.location || "");
    const delivery = normalizeUsLocationOrZip(
      effectiveStops[effectiveStops.length - 1]?.location || ""
    );

    if (!form.get("truck_id") || !form.get("load_number") || rate <= 0) {
      setError("Complete the required load fields.");
      setSaving(false);
      return;
    }

    if (!mileage.ok) {
      setError(mileage.error);
      setSaving(false);
      return;
    }

    if (!pickup.ok) {
      setError(`Pickup: ${pickup.error}`);
      setSaving(false);
      return;
    }

    if (!delivery.ok) {
      setError(`Delivery: ${delivery.error}`);
      setSaving(false);
      return;
    }

    effectiveStops[0] = { ...effectiveStops[0], location: pickup.value };
    effectiveStops[effectiveStops.length - 1] = {
      ...effectiveStops[effectiveStops.length - 1],
      location: delivery.value,
    };
    const endpoints = legacyLoadEndpoints(effectiveStops);

    if (stopError) {
      setError(stopError);
      setSaving(false);
      return;
    }

    const supabase = createClient();
    const { error: insertError } = await supabase.from("loads").insert({
      truck_id: String(form.get("truck_id")),
      load_number: String(form.get("load_number")).trim(),
      broker: String(form.get("broker") || "").trim(),
      pickup: pickup.value,
      delivery: delivery.value,
      pickup_date: endpoints.pickupDate,
      delivery_date: endpoints.deliveryDate,
      route_stops: effectiveStops,
      rate,
      loaded_miles: mileage.loadedMiles,
      deadhead_miles: mileage.deadheadMiles,
      status: "UPCOMING",
    });

    if (insertError) {
      setError(insertError.message);
      setSaving(false);
      return;
    }

    formElement.reset();
    setDraft({
      loadNumber: "",
      referenceNumber: "",
      broker: "",
      rate: "",
    });
    const freshRoute = emptyRoute();
    routeStopsRef.current = freshRoute;
    setRouteStops(freshRoute);
    setLoadedMiles("");
    calculatedRouteKeyRef.current = "";
    routeCalculationIdRef.current += 1;
    setRouteMileageNotice("");
    setSaving(false);
    setOpen(false);
    router.refresh();
  }

  function patchDraft(data: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...data }));
  }

  const calculateLoadedMiles = useCallback(async () => {
    const requestedStops = routeStopsRef.current.map((stop) => ({
      location: stop.location.trim(),
      zipCode: (stop.zipCode || "").trim(),
    }));
    const requestedRouteKey = routeMileageKey(routeStopsRef.current);
    const calculationId = ++routeCalculationIdRef.current;
    setRouteMileageNotice("");
    setRouteMileageBusy(true);
    try {
      const response = await fetch("/api/loads/route-miles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stops: requestedStops }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || "Could not calculate route miles.");
      }
      if (routeMileageKey(routeStopsRef.current) !== requestedRouteKey) return;
      const miles = Number(result?.loadedMiles);
      if (!Number.isFinite(miles) || miles <= 0) {
        throw new Error("The route did not return valid mileage. Enter miles manually.");
      }
      setLoadedMiles(String(Math.round(miles)));
      calculatedRouteKeyRef.current = requestedRouteKey;
      setRouteMileageNotice(`${Math.round(miles).toLocaleString()} estimated loaded miles added. Review or edit the value below.`);
    } catch (routeError) {
      if (calculationId === routeCalculationIdRef.current) {
        setRouteMileageNotice(
          routeError instanceof Error
            ? routeError.message
            : "Could not calculate route miles. Enter miles manually."
        );
      }
    } finally {
      if (calculationId === routeCalculationIdRef.current) setRouteMileageBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !detailsVisible || !routeLocationsAreReady(routeStops)) return;
    const requestedRouteKey = routeMileageKey(routeStops);
    if (calculatedRouteKeyRef.current === requestedRouteKey) return;

    const timeout = window.setTimeout(() => {
      void calculateLoadedMiles();
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [calculateLoadedMiles, detailsVisible, open, routeStops]);

  function changeRouteStops(nextStops: LoadStop[]) {
    const previousRouteKey = routeMileageKey(routeStopsRef.current);
    const nextRouteKey = routeMileageKey(nextStops);
    routeStopsRef.current = nextStops;
    if (nextRouteKey !== previousRouteKey) {
      routeCalculationIdRef.current += 1;
      calculatedRouteKeyRef.current = "";
      setLoadedMiles("");
      setRouteMileageBusy(false);
      setRouteMileageNotice("Route updated. Loaded Miles will recalculate automatically.");
    }
    setRouteStops(nextStops);
  }

  return (
    <>
      {open && (
        <form
          onSubmit={submit}
          className="fp-add-load-form"
        >
          <div className="fp-add-load-header md:col-span-2">
            <div>
              <span>{mode === "telegram" ? "Telegram Import" : "New Load"}</span>
              <h3>
                {mode === "telegram"
                  ? "Import Load from Telegram"
                  : "Add Load Manually"}
              </h3>
              <p>
                {mode === "telegram"
                  ? detailsVisible
                    ? "Review the details MileVoxa read from the Telegram message, complete anything missing, then save."
                    : "Paste the Telegram load message first. Load details will appear after MileVoxa reads the message."
                  : "Enter the core dispatch and financial information for this load."}
              </p>
            </div>
            <div className="fp-add-load-required">
              {detailsVisible ? "* Required fields" : "Step 1 of 2"}
            </div>
          </div>

          {mode === "telegram" && (
            <SmartLoadImport
              openSignal={smartImportSignal}
              dedicated
              onParsed={(data) => {
                patchDraft({
                  loadNumber: data.loadNumber ?? draft.loadNumber,
                  referenceNumber:
                    data.referenceNumber ?? draft.referenceNumber,
                  broker: data.broker ?? draft.broker,
                  rate: data.rate ?? draft.rate,
                });
                const nextStops = [...routeStopsRef.current];
                nextStops[0] = {
                  ...nextStops[0],
                  location: data.pickup ?? nextStops[0].location,
                  appointmentDate: data.pickupDate ?? nextStops[0].appointmentDate,
                };
                const lastIndex = nextStops.length - 1;
                nextStops[lastIndex] = {
                  ...nextStops[lastIndex],
                  location: data.delivery ?? nextStops[lastIndex].location,
                  appointmentDate: data.deliveryDate ?? nextStops[lastIndex].appointmentDate,
                };
                routeStopsRef.current = nextStops;
                routeCalculationIdRef.current += 1;
                setRouteStops(nextStops);
                setLoadedMiles("");
                calculatedRouteKeyRef.current = "";
                setRouteMileageNotice("");
                setDetailsVisible(true);
              }}
            />
          )}

          {detailsVisible && (
            <>
              <SelectTruck trucks={trucks} />
              <ControlledField
                name="load_number"
                label="Load ID *"
                value={draft.loadNumber}
                setValue={(v) => patchDraft({ loadNumber: v })}
              />

              {mode === "telegram" && draft.referenceNumber && (
                <div className="fp-telegram-ref-preview">
                  <span>Telegram REF #</span>
                  <strong>{draft.referenceNumber}</strong>
                  <small>
                    Reference is shown for review only because the current Loads table has no dedicated REF # column.
                  </small>
                </div>
              )}

              <ControlledField
                name="broker"
                label="Broker / Customer"
                value={draft.broker}
                setValue={(v) => patchDraft({ broker: v })}
                wide
              />
              <LoadStopsEditor stops={routeStops} onChange={changeRouteStops} />
              <div className="mv-load-route-mileage md:col-span-2">
                <span>
                  Enter City/State for every stop and add ZIP codes when available. Loaded Miles updates automatically after you pause. Facility entrances may differ; deadhead is excluded. You can edit the estimate. © openrouteservice / OpenStreetMap contributors.
                </span>
                {(routeMileageBusy || routeMileageNotice) && (
                  <small role="status" aria-live="polite">
                    {routeMileageBusy ? "Calculating route miles…" : routeMileageNotice}
                  </small>
                )}
              </div>
              <ControlledField
                name="rate"
                label="Rate *"
                type="number"
                step="0.01"
                value={draft.rate}
                setValue={(v) => patchDraft({ rate: v })}
              />
              <Field
                name="loaded_miles"
                label="Loaded Miles *"
                type="number"
                step="1"
                min="0"
                value={loadedMiles}
                onChange={(value) => {
                  setLoadedMiles(value);
                }}
              />
              <Field
                name="deadhead_miles"
                label="Deadhead Miles"
                type="number"
                step="1"
                min="0"
              />
            </>
          )}

          {error && (
            <div className="fp-add-load-error md:col-span-2">
              {error}
            </div>
          )}

          <div className="fp-add-load-footer md:col-span-2">
            <span>
              {detailsVisible ? (
                <>Load will be created with <b>Upcoming</b> status.</>
              ) : (
                <>Paste the Telegram message and click <b>Read Message &amp; Fill Load</b>.</>
              )}
            </span>

            <div className="fp-add-load-footer-actions">
              <button
                type="button"
                className="fp-add-load-close"
                onClick={() => setOpen(false)}
                disabled={saving}
              >
                Close
              </button>

              {detailsVisible && (
                <button
                  disabled={saving}
                  className="fp-add-load-save"
                >
                  {saving ? "Saving..." : "Save Load"}
                </button>
              )}
            </div>
          </div>
        </form>
      )}
    </>
  );
}

function SelectTruck({ trucks }: { trucks: Truck[] }) {
  return (
    <label className="fp-add-load-field">
      <span>
        Assign Truck *
      </span>
      <select
        name="truck_id"
        required
        className="fp-add-load-control"
      >
        <option value="">Select truck</option>
        {trucks.map((truck) => (
          <option key={truck.id} value={truck.id}>
            Truck #{truck.unit_number} — {[truck.make, truck.model].filter(Boolean).join(" ")}
          </option>
        ))}
      </select>
    </label>
  );
}

function ControlledField({
  name,
  label,
  type = "text",
  step,
  value,
  setValue,
  wide = false,
}: {
  name: string;
  label: string;
  type?: string;
  step?: string;
  value: string;
  setValue: (value: string) => void;
  wide?: boolean;
}) {
  return (
    <label className={`fp-add-load-field ${wide ? "wide" : ""}`}>
      <span>
        {label}
      </span>
      <input
        name={name}
        type={type}
        step={step}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="fp-add-load-control"
      />
    </label>
  );
}

function Field({
  name,
  label,
  type = "text",
  step,
  min,
  value,
  onChange,
}: {
  name: string;
  label: string;
  type?: string;
  step?: string;
  min?: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <label className="fp-add-load-field">
      <span>
        {label}
      </span>
      <input
        name={name}
        type={type}
        step={step}
        min={min}
        value={value}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        className="fp-add-load-control"
      />
    </label>
  );
}
