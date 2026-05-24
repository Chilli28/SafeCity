import { useEffect, useMemo, useState } from "react";

const FALLBACK_LOCATION = { lat: 17.385, lng: 78.4867 };

function locationTone(geolocation) {
  if (!geolocation || geolocation.status === "granted") {
    return "border-white/10 bg-black/25 text-red-50/85";
  }
  if (geolocation.status === "pending") {
    return "border-cyan-400/30 bg-cyan-500/15 text-cyan-100";
  }
  return "border-amber-400/30 bg-amber-500/15 text-amber-100";
}

export default function FloatingPanicButton({ onTrigger, cooldownUntil, geolocation }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  const remainingSeconds = useMemo(
    () => Math.max(0, Math.ceil((cooldownUntil - now) / 1000)),
    [cooldownUntil, now]
  );
  const coolingDown = remainingSeconds > 0;

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, []);

  const currentLocation = geolocation?.location || FALLBACK_LOCATION;
  const usingFallback = !geolocation || geolocation.status !== "granted";
  const canRequest = Boolean(
    geolocation?.requestPermission &&
      (geolocation.status === "prompt" || geolocation.status === "denied" || geolocation.status === "error")
  );

  const trigger = async () => {
    setError("");
    setBusy(true);
    try {
      await onTrigger(currentLocation);
    } catch (triggerError) {
      const message = triggerError?.message || "Unable to send panic alert.";
      setError(message);
      setOpen(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-[1000] flex flex-col items-start gap-3">
      {!open && error ? (
        <div className="pointer-events-auto max-w-[260px] rounded-2xl border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-100 shadow-glow backdrop-blur">
          {error}
        </div>
      ) : null}
      {open ? (
        <section className="pointer-events-auto w-[320px] max-w-[calc(100vw-2rem)] rounded-[28px] border border-red-500/30 bg-gradient-to-br from-red-600/30 via-rose-600/15 to-orange-500/15 p-5 shadow-glow backdrop-blur-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-red-100/80">Panic button</p>
              <h2 className="mt-1 font-display text-2xl text-white">Immediate distress alert</h2>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full border border-white/10 bg-black/30 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white transition hover:bg-black/50"
              aria-label="Close panic panel"
            >
              Close
            </button>
          </div>

          <div className={`mt-3 rounded-full border px-3 py-1 text-xs ${locationTone(geolocation)}`}>
            {currentLocation.lat.toFixed(4)}, {currentLocation.lng.toFixed(4)}
            {usingFallback ? <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-80">Fallback</span> : null}
            {!usingFallback && geolocation?.accuracy ? (
              <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-80">±{Math.round(geolocation.accuracy)} m</span>
            ) : null}
          </div>

          {usingFallback ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
              <span>
                Using Hyderabad city center.
                {geolocation?.error ? ` ${geolocation.error}` : ""}
              </span>
              {canRequest ? (
                <button
                  type="button"
                  onClick={() => geolocation.requestPermission()}
                  className="rounded-full border border-amber-300/40 bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-50 transition hover:bg-amber-400/30"
                >
                  Use my location
                </button>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={trigger}
            disabled={busy || coolingDown}
            className="mt-5 flex w-full items-center justify-center gap-3 rounded-[24px] bg-gradient-to-r from-red-500 via-rose-500 to-orange-500 px-5 py-5 text-lg font-black uppercase tracking-[0.24em] text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <span>🚨</span>}
            <span>{coolingDown ? `Cooldown ${remainingSeconds}s` : "Panic"}</span>
          </button>

          <div className="mt-4 rounded-[22px] border border-white/10 bg-slate-950/55 p-4 text-sm text-slate-200">
            {coolingDown ? (
              <div>
                <div className="font-semibold text-white">Finding nearest responder...</div>
                <div className="mt-1 text-slate-300">The button resets after the 120 second safety window.</div>
              </div>
            ) : (
              <div>
                <div className="font-semibold text-white">Ready for immediate activation</div>
                <div className="mt-1 text-slate-300">Hold your position while SafeCity locates the closest responder.</div>
              </div>
            )}
          </div>

          {error ? (
            <div className="mt-4 rounded-[22px] border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              {error}
            </div>
          ) : null}
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`pointer-events-auto relative flex items-center gap-2 rounded-full border px-4 py-3 text-xs font-bold uppercase tracking-[0.22em] text-white shadow-glow backdrop-blur-xl transition ${
          coolingDown
            ? "border-amber-400/40 bg-amber-500/30"
            : "border-red-400/30 bg-gradient-to-r from-red-500 via-rose-500 to-orange-500 hover:brightness-110"
        }`}
      >
        <span className="text-lg">🚨</span>
        <span>{coolingDown ? `Cooldown ${remainingSeconds}s` : open ? "Hide panic" : "Panic"}</span>
        {!coolingDown && !open ? <span className="absolute -right-1 -top-1 h-3 w-3 animate-ping rounded-full bg-red-400" /> : null}
      </button>
    </div>
  );
}
