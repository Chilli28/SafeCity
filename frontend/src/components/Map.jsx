import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet.heat";
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";

const HYDERABAD = [17.385, 78.4867];

const CATEGORY_META = {
  accident: { icon: "🔴", color: "#ff5f6d" },
  flood: { icon: "🌊", color: "#41c7ff" },
  power: { icon: "⚡", color: "#ffd166" },
  road: { icon: "🚧", color: "#f59e0b" },
  crowd: { icon: "👥", color: "#a855f7" },
  general: { icon: "📍", color: "#5eead4" }
};

const PANIC_ACTIVE_WINDOW_MS = 2 * 60 * 1000;

function createIcon(incident) {
  const meta = CATEGORY_META[String(incident.category || "general").toLowerCase()] || CATEGORY_META.general;
  return L.divIcon({
    className: "",
    html: `
      <div class="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-slate-950/90 text-lg shadow-lg shadow-black/40 animate-pulse" style="box-shadow: 0 0 0 6px color-mix(in srgb, ${meta.color} 18%, transparent);">
        <span>${meta.icon}</span>
      </div>
    `,
    iconSize: [48, 48],
    iconAnchor: [24, 24]
  });
}

function createPanicIcon() {
  return L.divIcon({
    className: "safecity-panic-icon",
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:54px;height:54px;">
        <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(239,68,68,0.45);animation:safecity-panic-ping 1.4s cubic-bezier(0,0,0.2,1) infinite;"></span>
        <span style="position:absolute;inset:8px;border-radius:9999px;background:rgba(239,68,68,0.65);animation:safecity-panic-ping 1.4s cubic-bezier(0,0,0.2,1) infinite;animation-delay:0.4s;"></span>
        <span style="position:relative;display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:9999px;background:linear-gradient(135deg,#ef4444,#f97316);box-shadow:0 0 0 4px rgba(254,202,202,0.35),0 0 18px rgba(239,68,68,0.7);font-size:18px;color:white;">🚨</span>
      </div>
    `,
    iconSize: [54, 54],
    iconAnchor: [27, 27]
  });
}

const PANIC_ICON = createPanicIcon();

function HeatOverlay({ points }) {
  const map = useMap();
  const layerRef = useRef(null);

  useEffect(() => {
    if (!map) {
      return;
    }

    const latLngs = points.map((point) => [Number(point.lat), Number(point.lng), Math.max(Number(point.weight || point.severity || 1), 1)]);
    if (!layerRef.current) {
      layerRef.current = L.heatLayer(latLngs, {
        radius: 28,
        blur: 20,
        maxZoom: 14,
        gradient: {
          0.2: "#1d4ed8",
          0.4: "#0ea5e9",
          0.6: "#f59e0b",
          0.8: "#f97316",
          1.0: "#ef4444"
        }
      }).addTo(map);
    } else {
      layerRef.current.setLatLngs(latLngs);
    }

    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [map, points]);

  return null;
}

function FlyToSelected({ incident, focusToken }) {
  const map = useMap();
  const lastTokenRef = useRef(null);

  useEffect(() => {
    if (!map || !incident || focusToken === lastTokenRef.current) {
      return;
    }
    const lat = Number(incident.lat);
    const lng = Number(incident.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return;
    }
    lastTokenRef.current = focusToken;
    map.flyTo([lat, lng], 16, { duration: 1.1 });
  }, [map, incident, focusToken]);

  return null;
}

export default function Map({ incidents, heatmap, selectedIncident, onIncidentSelect, focusToken, activePanics = [], onPanic, geolocation, panicCooldownUntil = 0 }) {
  const center = useMemo(() => HYDERABAD, []);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const remainingCooldown = Math.max(0, Math.ceil((Number(panicCooldownUntil) - now) / 1000));
  const coolingDown = remainingCooldown > 0;
  const livePanics = useMemo(
    () => activePanics.filter((alert) => Date.now() - Number(alert.timestamp || 0) <= PANIC_ACTIVE_WINDOW_MS),
    [activePanics, now]
  );
  const usingFallback = !geolocation || geolocation.status !== "granted";

  const handlePanic = async () => {
    if (!onPanic || busy || coolingDown) {
      return;
    }
    const fix = geolocation?.location || { lat: HYDERABAD[0], lng: HYDERABAD[1] };
    setError("");
    setBusy(true);
    try {
      await onPanic(fix);
    } catch (panicError) {
      setError(panicError.message || "Could not send panic alert.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="safecity-map" className="relative h-[72vh] overflow-hidden rounded-[28px] border border-white/10 bg-slate-950/80 shadow-glow md:h-[calc(100vh-10rem)]">
      <MapContainer center={center} zoom={11} className="h-full w-full">
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <HeatOverlay points={heatmap} />
        <FlyToSelected incident={selectedIncident} focusToken={focusToken} />
        {incidents.map((incident) => (
          <Marker
            key={incident.id}
            position={[Number(incident.lat), Number(incident.lng)]}
            icon={createIcon(incident)}
            eventHandlers={{ click: () => onIncidentSelect?.(incident) }}
          >
            <Popup>
              <div className="max-w-[220px] space-y-2 text-slate-900">
                <div className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">{incident.category}</div>
                <div className="text-base font-semibold">{incident.description}</div>
                <div className="text-xs text-slate-600">
                  Severity {incident.severity || 1} · {Number(incident.lat).toFixed(4)}, {Number(incident.lng).toFixed(4)}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
        {selectedIncident ? (
          <CircleMarker
            center={[Number(selectedIncident.lat), Number(selectedIncident.lng)]}
            radius={22}
            pathOptions={{ color: "#f97316", fillColor: "#fb923c", fillOpacity: 0.22, weight: 2 }}
          />
        ) : null}
        {livePanics.map((alert) => {
          const ageSeconds = Math.max(0, Math.round((Date.now() - Number(alert.timestamp || 0)) / 1000));
          return (
            <Marker
              key={alert.key || `${alert.userId}:${alert.timestamp}`}
              position={[Number(alert.lat), Number(alert.lng)]}
              icon={PANIC_ICON}
              zIndexOffset={1000}
            >
              <Popup>
                <div className="max-w-[240px] space-y-2 text-slate-900">
                  <div className="text-sm font-bold uppercase tracking-[0.2em] text-red-600">Active panic</div>
                  <div className="text-sm font-semibold">User {String(alert.userId || "unknown").slice(0, 8)}</div>
                  <div className="text-xs text-slate-600">
                    {ageSeconds < 60 ? `${ageSeconds}s ago` : `${Math.round(ageSeconds / 60)}m ago`} · {Number(alert.lat).toFixed(4)}, {Number(alert.lng).toFixed(4)}
                  </div>
                  {Array.isArray(alert.responders) && alert.responders.length ? (
                    <div className="text-xs text-slate-700">
                      {alert.responders.length} responder{alert.responders.length > 1 ? "s" : ""} dispatched
                    </div>
                  ) : null}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      <div className="pointer-events-none absolute left-4 top-4 rounded-full border border-white/10 bg-slate-950/70 px-4 py-2 text-xs font-semibold uppercase tracking-[0.25em] text-slate-300 backdrop-blur">
        Hyderabad live map
      </div>

      {livePanics.length ? (
        <div className="pointer-events-none absolute right-4 top-4 flex items-center gap-2 rounded-full border border-red-400/40 bg-red-500/20 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-red-50 shadow-glow backdrop-blur">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-300 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-red-400" />
          </span>
          {livePanics.length} active panic{livePanics.length > 1 ? "s" : ""}
        </div>
      ) : null}

      {onPanic ? (
        <div className="pointer-events-auto absolute bottom-20 right-4 flex flex-col items-end gap-2">
          {error ? (
            <div className="max-w-[260px] rounded-2xl border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-100 shadow-glow backdrop-blur">
              {error}
            </div>
          ) : null}
          {usingFallback ? (
            <div className="max-w-[260px] rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100 shadow-glow backdrop-blur">
              Using Hyderabad city center. Grant location for accurate panic dispatch.
            </div>
          ) : null}
          <button
            type="button"
            onClick={handlePanic}
            disabled={busy || coolingDown}
            className={`group relative flex h-16 w-16 items-center justify-center rounded-full border text-2xl text-white shadow-glow transition disabled:cursor-not-allowed disabled:opacity-70 ${
              coolingDown
                ? "border-amber-400/40 bg-amber-500/40"
                : "border-red-400/40 bg-gradient-to-br from-red-500 via-rose-500 to-orange-500 hover:scale-105 hover:brightness-110"
            }`}
            title={coolingDown ? `Cooldown ${remainingCooldown}s` : "Trigger panic alert"}
          >
            {!coolingDown ? <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-red-500/40" /> : null}
            {busy ? (
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <span>🚨</span>
            )}
            <span className="pointer-events-none absolute -top-2 right-full mr-3 hidden whitespace-nowrap rounded-full border border-white/15 bg-slate-950/85 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-100 backdrop-blur group-hover:block">
              {coolingDown ? `Cooldown ${remainingCooldown}s` : "Panic"}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
