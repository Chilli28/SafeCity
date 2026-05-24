import { useEffect, useMemo, useState } from "react";

const FALLBACK_LOCATION = { lat: 17.385, lng: 78.4867 };

export default function PanicButton({ onTrigger, cooldownUntil }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [currentLocation, setCurrentLocation] = useState(FALLBACK_LOCATION);
  const [now, setNow] = useState(Date.now());
  const remainingSeconds = useMemo(() => Math.max(0, Math.ceil((cooldownUntil - now) / 1000)), [cooldownUntil, now]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!navigator.geolocation) {
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCurrentLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
      },
      () => {},
      { enableHighAccuracy: true, timeout: 5000 }
    );
  }, []);

  const trigger = async () => {
    setError("");
    setBusy(true);
    try {
      await onTrigger(currentLocation);
    } catch (triggerError) {
      setError(triggerError.message || "Unable to send panic alert.");
    } finally {
      setBusy(false);
    }
  };

  const coolingDown = remainingSeconds > 0;

  return (
    <section className="rounded-[28px] border border-red-500/20 bg-gradient-to-br from-red-500/18 to-orange-500/12 p-5 shadow-glow backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-red-100/70">Panic button</p>
          <h2 className="mt-1 font-display text-2xl text-white">Immediate distress alert</h2>
        </div>
        <div className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-xs text-red-50/85">
          {currentLocation.lat.toFixed(4)}, {currentLocation.lng.toFixed(4)}
        </div>
      </div>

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
            <div className="font-semibold text-white">Finding nearest responder... </div>
            <div className="mt-1 text-slate-300">The button resets automatically after the 120 second safety window.</div>
          </div>
        ) : (
          <div>
            <div className="font-semibold text-white">Ready for immediate activation</div>
            <div className="mt-1 text-slate-300">Hold your position while SafeCity locates the closest responder.</div>
          </div>
        )}
      </div>

      {error ? <div className="mt-4 rounded-[22px] border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">{error}</div> : null}
    </section>
  );
}
