import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Map from "./components/Map";
import ReportPanel from "./components/ReportPanel";
import FloatingPanicButton from "./components/FloatingPanicButton";
import EventLog from "./components/EventLog";
import StatsBar from "./components/StatsBar";
import NearbyList from "./components/NearbyList";
import RecentIssuesPanel from "./components/RecentIssuesPanel";
import { useValkey } from "./hooks/useValkey";
import { useWebSocket } from "./hooks/useWebSocket";
import { useGeolocation, GEOLOCATION_STATUS } from "./hooks/useGeolocation";
import { SESSION_TOKEN } from "./config";

const HYDERABAD_CENTER = [17.385, 78.4867];
const PANIC_ACTIVE_WINDOW_MS = 2 * 60 * 1000;
const NEARBY_RADIUS_KM = 5;
const NEARBY_REFRESH_MS = 15000;

function uniqueById(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = item?.id || item?.streamId || `${item?.type || "event"}:${item?.timestamp || 0}:${item?.userId || item?.description || item?.message || "event"}`;
    if (!item || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function normalizeIncident(record) {
  return {
    ...record,
    lat: Number(record.lat),
    lng: Number(record.lng),
    severity: Number(record.severity || 1),
    timestamp: Number(record.timestamp || Date.now())
  };
}

export default function App() {
  const api = useValkey();
  const [stats, setStats] = useState({ activeIncidents: 0, suppressedAlerts: 0, respondersOnline: 0, streamLength: 0, presenceCount: 0, nearbyCacheStatus: "MISS" });
  const [incidents, setIncidents] = useState([]);
  const [heatmap, setHeatmap] = useState([]);
  const [events, setEvents] = useState([]);
  const [similarIncidents, setSimilarIncidents] = useState([]);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [focusToken, setFocusToken] = useState(0);
  const [reportLoading, setReportLoading] = useState(false);
  const [panicCooldownUntil, setPanicCooldownUntil] = useState(0);
  const [demoMode, setDemoMode] = useState(() => localStorage.getItem("safecity.demoMode") === "1");
  const [eventsOpen, setEventsOpen] = useState(false);
  const [panicAlerts, setPanicAlerts] = useState([]);
  const [nearbyIncidents, setNearbyIncidents] = useState([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState("");
  const [nearbyUpdatedAt, setNearbyUpdatedAt] = useState(null);

  const geolocation = useGeolocation();

  const mapRef = useRef(null);

  const visibleIncidents = useMemo(() => incidents.filter((incident) => demoMode || incident.source !== "demo"), [incidents, demoMode]);
  const visibleEvents = useMemo(() => events.filter((event) => demoMode || event.source !== "demo"), [events, demoMode]);
  const visibleNearby = useMemo(() => nearbyIncidents.filter((incident) => demoMode || incident.source !== "demo"), [nearbyIncidents, demoMode]);
  const nearbyOrigin = useMemo(() => {
    if (geolocation.status === GEOLOCATION_STATUS.granted && geolocation.location) {
      return {
        lat: geolocation.location.lat,
        lng: geolocation.location.lng,
        accuracy: geolocation.accuracy,
        isLive: true
      };
    }
    return { lat: HYDERABAD_CENTER[0], lng: HYDERABAD_CENTER[1], accuracy: null, isLive: false };
  }, [geolocation.status, geolocation.location?.lat, geolocation.location?.lng, geolocation.accuracy]);
  const activePanics = useMemo(
    () =>
      panicAlerts
        .filter((alert) => Number.isFinite(alert.lat) && Number.isFinite(alert.lng) && Date.now() - Number(alert.timestamp || 0) <= PANIC_ACTIVE_WINDOW_MS)
        .sort((left, right) => Number(right.timestamp || 0) - Number(left.timestamp || 0)),
    [panicAlerts]
  );
  const recentIssues = useMemo(
    () =>
      [...visibleIncidents]
        .sort((left, right) => Number(right.timestamp || 0) - Number(left.timestamp || 0))
        .slice(0, 5),
    [visibleIncidents]
  );

  const focusOnIncident = useCallback((incident) => {
    if (!incident) {
      return;
    }
    setSelectedIncident(incident);
    setFocusToken((value) => value + 1);
    if (mapRef.current && typeof mapRef.current.scrollIntoView === "function") {
      mapRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const focusOnEvent = useCallback((event) => {
    if (!event) {
      return;
    }
    const proceed = (incident) => {
      focusOnIncident(incident);
      setEventsOpen(false);
    };

    if (event.incident) {
      proceed(normalizeIncident(event.incident));
      return;
    }
    const incidentId = event.incidentId || event.id;
    if (incidentId) {
      const match = incidents.find((incident) => incident.id === incidentId);
      if (match) {
        proceed(match);
        return;
      }
    }
    if (event.lat !== undefined && event.lng !== undefined) {
      proceed({
        id: event.streamId || `event:${event.timestamp || Date.now()}`,
        lat: Number(event.lat),
        lng: Number(event.lng),
        description: event.description || event.message || "Event",
        category: event.category || event.type || "general",
        severity: Number(event.severity || 1),
        timestamp: Number(event.timestamp || Date.now())
      });
    }
  }, [focusOnIncident, incidents]);

  const hydrateDashboard = async () => {
    const [statsResponse, heatmapResponse, eventsResponse, nearbyResponse] = await Promise.all([
      api.getStats(),
      api.getHeatmap(),
      api.getEvents(),
      api.getNearbyIncidents(HYDERABAD_CENTER[0], HYDERABAD_CENTER[1], 50)
    ]);

    setStats({
      activeIncidents: statsResponse.activeIncidents,
      suppressedAlerts: statsResponse.suppressedAlerts,
      respondersOnline: statsResponse.respondersOnline,
      streamLength: statsResponse.streamLength,
      presenceCount: statsResponse.presenceCount,
      nearbyCacheStatus: nearbyResponse.cacheStatus || statsResponse.nearbyCacheStatus || "MISS"
    });

    setHeatmap((heatmapResponse.heatmap || []).map(normalizeIncident));
    setEvents(uniqueById([...(eventsResponse.events || []), ...(statsResponse.recentEvents || [])]).map((event) => ({ ...event, timestamp: Number(event.timestamp || Date.now()) })));
    setIncidents(uniqueById([...(nearbyResponse.incidents || []), ...(statsResponse.critical || [])]).map(normalizeIncident));
  };

  useEffect(() => {
    hydrateDashboard().catch(() => {});
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      api.getStats().then((nextStats) => {
        setStats({
          activeIncidents: nextStats.activeIncidents,
          suppressedAlerts: nextStats.suppressedAlerts,
          respondersOnline: nextStats.respondersOnline,
          streamLength: nextStats.streamLength,
          presenceCount: nextStats.presenceCount,
          nearbyCacheStatus: nextStats.nearbyCacheStatus || "MISS"
        });
      }).catch(() => {});
    }, 10000);

    return () => window.clearInterval(interval);
  }, [api]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setPanicAlerts((current) => current.filter((alert) => Date.now() - Number(alert.timestamp || 0) <= PANIC_ACTIVE_WINDOW_MS));
    }, 5000);
    return () => window.clearInterval(interval);
  }, []);

  const loadNearby = useCallback(async () => {
    if (!nearbyOrigin) {
      return;
    }
    setNearbyLoading(true);
    setNearbyError("");
    try {
      const response = await api.getNearbyIncidents(nearbyOrigin.lat, nearbyOrigin.lng, NEARBY_RADIUS_KM);
      const list = (response.incidents || []).map(normalizeIncident);
      setNearbyIncidents(list);
      setNearbyUpdatedAt(Date.now());
    } catch (fetchError) {
      setNearbyError(fetchError.message || "Could not load nearby incidents.");
    } finally {
      setNearbyLoading(false);
    }
  }, [api, nearbyOrigin?.lat, nearbyOrigin?.lng]);

  useEffect(() => {
    loadNearby();
    const interval = window.setInterval(() => {
      loadNearby();
    }, NEARBY_REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [loadNearby]);

  const handleWebSocketEvent = (event) => {
    if (!event) {
      return;
    }

    if (event.type === "incident.created" || event.type === "incident.zone") {
      if (event.incident) {
        const incident = normalizeIncident(event.incident);
        setIncidents((current) => uniqueById([incident, ...current]));
        setHeatmap((current) => uniqueById([incident, ...current]));
        setSelectedIncident(incident);
      }

      if (Array.isArray(event.similarIncidents) && event.similarIncidents.length) {
        setSimilarIncidents(event.similarIncidents.map(normalizeIncident));
      }
      return;
    }

    if (event.type === "panic.triggered") {
      const lat = Number(event.lat);
      const lng = Number(event.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const alertKey = `${event.userId || "anon"}:${Number(event.timestamp || Date.now())}`;
        setPanicAlerts((current) => {
          const filtered = current.filter((existing) => existing.key !== alertKey);
          return [
            { key: alertKey, userId: event.userId || "unknown", lat, lng, timestamp: Number(event.timestamp || Date.now()), responders: event.responders || [] },
            ...filtered
          ].slice(0, 50);
        });
      }
      setEvents((current) => uniqueById([{ ...event, timestamp: Number(event.timestamp || Date.now()) }, ...current]));
      return;
    }

    if (event.type === "socket.disconnected") {
      return;
    }

    if (event.type) {
      setEvents((current) => uniqueById([{ ...event, timestamp: Number(event.timestamp || Date.now()) }, ...current]));
    }
  };

  useWebSocket(handleWebSocketEvent);

  const submitIncident = async (payload) => {
    setReportLoading(true);
    try {
      const response = await api.reportIncident(payload);
      const incident = normalizeIncident(response.incident);
      setIncidents((current) => uniqueById([incident, ...current]));
      setSimilarIncidents((response.similarIncidents || []).map(normalizeIncident));
      setSelectedIncident(incident);
      loadNearby();
    } finally {
      setReportLoading(false);
    }
  };

  const triggerPanic = async ({ lat, lng }) => {
    try {
      const response = await api.triggerPanic({ userId: SESSION_TOKEN, lat, lng });
      setPanicCooldownUntil(Date.now() + Number(response.cooldownSeconds || 30) * 1000);
      const timestamp = Date.now();
      if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
        const alertKey = `${SESSION_TOKEN}:${timestamp}`;
        setPanicAlerts((current) => [
          { key: alertKey, userId: SESSION_TOKEN, lat: Number(lat), lng: Number(lng), timestamp, responders: response.responders || [] },
          ...current.filter((existing) => existing.key !== alertKey)
        ].slice(0, 50));
      }
      setEvents((current) => uniqueById([{ type: "panic.triggered", userId: SESSION_TOKEN, timestamp, message: response.message }, ...current]));
      return response;
    } catch (panicError) {
      const message = String(panicError?.message || "");
      if (/cooldown/i.test(message) || /too many panic/i.test(message)) {
        setPanicCooldownUntil((current) => {
          const projected = Date.now() + 30 * 1000;
          return Math.max(current || 0, projected);
        });
      }
      throw panicError;
    }
  };

  const toggleDemoMode = async () => {
    const nextMode = !demoMode;
    setDemoMode(nextMode);
    localStorage.setItem("safecity.demoMode", nextMode ? "1" : "0");

    if (nextMode) {
      try {
        const demoResponse = await api.seedDemo();
        const demoIncidents = (demoResponse.incidents || []).map(normalizeIncident);
        setIncidents((current) => uniqueById([...demoIncidents, ...current]));
        setHeatmap((current) => uniqueById([...demoIncidents, ...current]));
        setEvents((current) => uniqueById(demoIncidents.map((incident) => ({
          type: "incident.created",
          source: "demo",
          timestamp: incident.timestamp,
          description: incident.description,
          category: incident.category,
          incident
        })).concat(current)));
      } catch (error) {
        setDemoMode(false);
        localStorage.setItem("safecity.demoMode", "0");
      }
    }
  };

  return (
    <div className="min-h-screen text-white">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_top_left,_rgba(20,184,166,0.18),_transparent_30%),radial-gradient(circle_at_top_right,_rgba(249,115,22,0.18),_transparent_26%),linear-gradient(180deg,_#06111c_0%,_#091421_100%)]" />
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:72px_72px] opacity-50" />

      <div className="relative mx-auto flex max-w-[1600px] flex-col gap-5 px-4 py-4 md:px-6 md:py-6">
        <header className="rounded-[30px] border border-white/10 bg-white/6 px-5 py-4 shadow-glow backdrop-blur-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-slate-400">SafeCity</p>
              <h1 className="mt-2 font-display text-3xl text-white md:text-5xl">Real-time city safety control room</h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-300 md:text-base">
                Hyderabad incidents, responder routing, panic escalation, and a live stream of public safety events in one dashboard.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setEventsOpen(true)}
                className="relative rounded-full border border-cyan-400/30 bg-cyan-500/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-cyan-100 transition hover:bg-cyan-500/20"
              >
                Audit trail
                {visibleEvents.length ? (
                  <span className="ml-2 rounded-full bg-cyan-400/30 px-2 py-0.5 text-[10px] font-semibold tracking-[0.18em] text-cyan-50">
                    {visibleEvents.length}
                  </span>
                ) : null}
              </button>
              {geolocation.status === GEOLOCATION_STATUS.granted ? (
                <div className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-100">
                  📍 Live location {geolocation.accuracy ? `· ±${Math.round(geolocation.accuracy)}m` : ""}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => geolocation.requestPermission?.()}
                  disabled={geolocation.status === GEOLOCATION_STATUS.unsupported || geolocation.status === GEOLOCATION_STATUS.pending}
                  className="rounded-full border border-amber-400/30 bg-amber-500/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-amber-100 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {geolocation.status === GEOLOCATION_STATUS.pending
                    ? "Locating..."
                    : geolocation.status === GEOLOCATION_STATUS.denied
                      ? "Location blocked"
                      : geolocation.status === GEOLOCATION_STATUS.unsupported
                        ? "No geolocation"
                        : "Use my location"}
                </button>
              )}
              <button
                type="button"
                onClick={toggleDemoMode}
                className={`rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] transition ${
                  demoMode ? "border-signal-lime/40 bg-signal-lime/15 text-signal-lime" : "border-white/10 bg-white/5 text-slate-200"
                }`}
              >
                Demo Mode {demoMode ? "On" : "Off"}
              </button>
              <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-300">
                Session {SESSION_TOKEN.slice(0, 8)}
              </div>
            </div>
          </div>
        </header>

        <StatsBar stats={stats} />

        <section className="grid gap-5 xl:grid-cols-2">
          <RecentIssuesPanel items={recentIssues} onSelect={focusOnIncident} />
          <NearbyList
            items={visibleNearby}
            onSelect={focusOnIncident}
            radiusKm={NEARBY_RADIUS_KM}
            origin={nearbyOrigin}
            loading={nearbyLoading}
            error={nearbyError}
            onRefresh={loadNearby}
            onRequestLocation={() => geolocation.requestPermission?.()}
            lastUpdated={nearbyUpdatedAt}
          />
        </section>

        <section ref={mapRef} className="grid gap-5 xl:grid-cols-[1.8fr_1fr]">
          <div className="relative">
            <Map
              incidents={visibleIncidents}
              heatmap={heatmap}
              selectedIncident={selectedIncident}
              focusToken={focusToken}
              onIncidentSelect={focusOnIncident}
              activePanics={activePanics}
              onPanic={triggerPanic}
              geolocation={geolocation}
              panicCooldownUntil={panicCooldownUntil}
            />
            <div className="pointer-events-none absolute bottom-4 left-4 right-4 rounded-[24px] border border-white/10 bg-slate-950/75 p-4 shadow-glow backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-200">
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 rounded-full bg-emerald-400 shadow-[0_0_18px_rgba(74,222,128,0.8)]" />
                  WebSocket live with exponential reconnect
                </div>
                <div className="text-xs text-slate-400">
                  Hyderabad center {HYDERABAD_CENTER[0].toFixed(4)}, {HYDERABAD_CENTER[1].toFixed(4)}
                </div>
              </div>
            </div>
          </div>

          <ReportPanel onSubmit={submitIncident} similarIncidents={similarIncidents} loading={reportLoading} geolocation={geolocation} />
        </section>
      </div>

      <FloatingPanicButton onTrigger={triggerPanic} cooldownUntil={panicCooldownUntil} geolocation={geolocation} />
      <EventLog events={visibleEvents} open={eventsOpen} onClose={() => setEventsOpen(false)} onSelect={focusOnEvent} />
    </div>
  );
}
