import { getSeverityScheme } from "../utils/severity";

function formatAge(timestamp) {
  if (!timestamp) {
    return "just now";
  }
  const minutes = Math.max(1, Math.round((Date.now() - Number(timestamp)) / 60000));
  return `${minutes}m ago`;
}

function formatDistance(distanceKm) {
  if (!Number.isFinite(distanceKm)) {
    return null;
  }
  if (distanceKm < 1) {
    return `${Math.max(10, Math.round(distanceKm * 1000))} m away`;
  }
  return `${distanceKm.toFixed(2)} km away`;
}

function originLabel(origin) {
  if (!origin) {
    return "Hyderabad center";
  }
  if (origin.isLive) {
    return origin.accuracy ? `Your location · ±${Math.round(origin.accuracy)}m` : "Your location";
  }
  return "Hyderabad center";
}

export default function NearbyList({ items, onSelect, radiusKm, origin, loading, error, onRefresh, onRequestLocation, lastUpdated }) {
  return (
    <section className="rounded-[28px] border border-white/10 bg-white/6 p-5 shadow-glow backdrop-blur-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-slate-400">Nearby incidents</p>
          <h2 className="mt-1 font-display text-2xl text-white">Within {radiusKm || 5} km</h2>
          <p className="mt-1 text-xs text-slate-300/80">
            GEOSEARCH · {originLabel(origin)}
            {lastUpdated ? ` · refreshed ${formatAge(lastUpdated)}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {origin?.isLive ? null : onRequestLocation ? (
            <button
              type="button"
              onClick={onRequestLocation}
              className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-100 transition hover:bg-amber-500/25"
            >
              Use my location
            </button>
          ) : null}
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="rounded-full border border-white/10 bg-slate-950/55 px-3 py-1 text-[10px] uppercase tracking-[0.18em] text-slate-300 transition hover:bg-slate-950/85 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Refreshing..." : "↻ Refresh"}
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="mt-4 rounded-2xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
          {error}
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        {items.length ? (
          items.map((incident, index) => {
            const scheme = getSeverityScheme(incident.severity);
            const distance = formatDistance(Number(incident.distanceKm));
            return (
              <button
                key={incident.id}
                type="button"
                onClick={() => onSelect?.(incident)}
                className={`relative flex w-full items-start justify-between gap-4 overflow-hidden rounded-2xl border px-4 py-3 text-left transition ${scheme.cardClass}`}
              >
                <span className={`absolute inset-y-0 left-0 w-1 ${scheme.barClass}`} aria-hidden />
                <div className="pl-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-slate-300">
                    <span className="flex items-center gap-1 rounded-full border border-white/15 px-2 py-1 text-slate-200">
                      <span className={`h-1.5 w-1.5 rounded-full ${scheme.accentClass}`} aria-hidden />
                      #{index + 1}
                    </span>
                    <span>{incident.category}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] ${scheme.badgeClass}`}>
                      {scheme.label}
                    </span>
                    {distance ? (
                      <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] text-cyan-50">
                        {distance}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2 font-semibold text-white">{incident.description}</div>
                  <div className="mt-1 text-xs text-slate-300/80">{formatAge(incident.timestamp)}</div>
                </div>
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-base font-black text-white ${scheme.pillClass}`}>
                  {scheme.level}
                </div>
              </button>
            );
          })
        ) : loading ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-400">
            Searching incidents within {radiusKm || 5} km...
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-400">
            No incidents reported within {radiusKm || 5} km. Stay safe out there.
          </div>
        )}
      </div>
    </section>
  );
}
