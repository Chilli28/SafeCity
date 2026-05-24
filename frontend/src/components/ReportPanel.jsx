import { useState } from "react";

const PRESET_CATEGORIES = [
  { value: "accident", label: "Accident" },
  { value: "flood", label: "Flood" },
  { value: "power", label: "Power" },
  { value: "road", label: "Road" },
  { value: "crowd", label: "Crowd" }
];
const OTHER_VALUE = "other";

function locationLabel(geolocation) {
  if (!geolocation) {
    return "Locating...";
  }
  if (geolocation.status === "pending") {
    return "Locating...";
  }
  if (geolocation.status === "granted") {
    return `${geolocation.location.lat.toFixed(4)}, ${geolocation.location.lng.toFixed(4)}`;
  }
  if (geolocation.status === "unsupported") {
    return "Location unsupported";
  }
  if (geolocation.status === "denied") {
    return "Permission denied";
  }
  return "Location pending";
}

function locationTone(geolocation) {
  if (!geolocation) {
    return "border-white/10 bg-white/6 text-slate-300";
  }
  if (geolocation.status === "granted") {
    return "border-emerald-400/30 bg-emerald-500/15 text-emerald-100";
  }
  if (geolocation.status === "pending") {
    return "border-cyan-400/30 bg-cyan-500/15 text-cyan-100";
  }
  if (geolocation.status === "denied" || geolocation.status === "error" || geolocation.status === "unsupported") {
    return "border-amber-400/30 bg-amber-500/15 text-amber-100";
  }
  return "border-white/10 bg-white/6 text-slate-300";
}

function normalizeOtherCategory(input) {
  return String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

export default function ReportPanel({ onSubmit, similarIncidents, loading, geolocation }) {
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("accident");
  const [otherCategory, setOtherCategory] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const usingFallback = !geolocation || geolocation.status !== "granted";
  const canRequest = Boolean(geolocation?.requestPermission && (geolocation.status === "prompt" || geolocation.status === "denied" || geolocation.status === "error"));
  const isOther = category === OTHER_VALUE;

  const submit = async (event) => {
    event.preventDefault();
    setError("");

    if (!description.trim()) {
      setError("Add a short description before reporting.");
      return;
    }

    let finalCategory = category;
    if (isOther) {
      const normalized = normalizeOtherCategory(otherCategory);
      if (!normalized || normalized.length < 2) {
        setError("Tell us what category this incident belongs to.");
        return;
      }
      finalCategory = normalized;
    }

    const fixLocation = geolocation?.location;
    if (!fixLocation) {
      setError("Location is not available yet.");
      return;
    }

    try {
      await onSubmit({
        description: description.trim(),
        category: finalCategory,
        lat: fixLocation.lat,
        lng: fixLocation.lng
      });
      setSubmitted(true);
      setDescription("");
      if (isOther) {
        setOtherCategory("");
      }
    } catch (submitError) {
      setError(submitError.message);
    }
  };

  return (
    <section className="rounded-[28px] border border-white/10 bg-white/6 p-5 shadow-glow backdrop-blur-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-slate-400">Report incident</p>
          <h2 className="mt-1 font-display text-2xl text-white">Tell SafeCity what you see</h2>
        </div>
        <div className={`rounded-full border px-3 py-1 text-xs ${locationTone(geolocation)}`}>
          {locationLabel(geolocation)}
        </div>
      </div>

      {usingFallback ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <span>
            Using Hyderabad city center until you share your location.
            {geolocation?.error ? ` ${geolocation.error}` : ""}
          </span>
          {canRequest ? (
            <button
              type="button"
              onClick={() => geolocation.requestPermission()}
              className="rounded-full border border-amber-300/40 bg-amber-400/20 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-50 transition hover:bg-amber-400/30"
            >
              Use my location
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mt-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-2 text-[11px] uppercase tracking-[0.18em] text-emerald-100">
          Live device fix{geolocation.accuracy ? ` · ±${Math.round(geolocation.accuracy)} m` : ""}
        </div>
      )}

      <form className="mt-5 space-y-4" onSubmit={submit}>
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Describe the incident, who is affected, and anything urgent..."
          className="min-h-28 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-signal-teal/70"
        />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {PRESET_CATEGORIES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setCategory(option.value)}
              className={`rounded-2xl border px-4 py-3 text-sm font-semibold transition ${
                category === option.value
                  ? "border-signal-teal/70 bg-signal-teal/15 text-white"
                  : "border-white/10 bg-slate-950/50 text-slate-300 hover:border-white/20"
              }`}
            >
              {option.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCategory(OTHER_VALUE)}
            className={`rounded-2xl border px-4 py-3 text-sm font-semibold transition ${
              isOther
                ? "border-signal-teal/70 bg-signal-teal/15 text-white"
                : "border-white/10 bg-slate-950/50 text-slate-300 hover:border-white/20"
            }`}
          >
            Other
          </button>
        </div>

        {isOther ? (
          <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/40 p-3">
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-300">Custom category</span>
              <input
                type="text"
                value={otherCategory}
                onChange={(event) => setOtherCategory(event.target.value)}
                maxLength={48}
                placeholder="e.g. tree fallen, gas leak, animal attack"
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-signal-teal/70"
              />
            </label>
            <p className="text-[11px] text-slate-400">
              We will save this as <span className="font-mono text-slate-200">{normalizeOtherCategory(otherCategory) || "your-label"}</span> so it can be searched and grouped with other custom reports.
            </p>
          </div>
        ) : null}

        {error ? <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div> : null}
        {submitted ? <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100 animate-rise">Your report is live.</div> : null}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center rounded-2xl bg-gradient-to-r from-signal-red to-orange-500 px-5 py-4 text-sm font-bold uppercase tracking-[0.18em] text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loading ? "Sending report..." : "Submit report"}
        </button>
      </form>

      <div className="mt-5 rounded-[24px] border border-white/10 bg-slate-950/60 p-4">
        <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">Similar past incidents</div>
        <div className="mt-3 space-y-3">
          {similarIncidents.length ? (
            similarIncidents.map((incident) => (
              <div key={incident.id} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-200">
                <div className="font-semibold text-white">{incident.description}</div>
                <div className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">
                  {incident.category} · Severity {incident.severity || 1}
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-400">
              No similar incidents yet.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
