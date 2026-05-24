import { useEffect, useRef } from "react";

function eventTone(event) {
  if (event.type === "panic" || event.channel === "alerts:panic") {
    return "border-red-400/20 bg-red-500/10 text-red-100";
  }
  if (event.type === "incident.created" || event.type === "incident" || event.channel?.startsWith("alerts:zone:")) {
    return "border-cyan-400/20 bg-cyan-500/10 text-cyan-100";
  }
  return "border-white/10 bg-white/5 text-slate-200";
}

export default function EventLog({ events, open, onClose, onSelect }) {
  const scrollerRef = useRef(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
    }
    const handleKey = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [events, open, onClose]);

  return (
    <div
      className={`fixed inset-0 z-[1100] transition ${open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`}
      aria-hidden={!open}
    >
      <button
        type="button"
        aria-label="Close audit trail"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Live audit trail"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-slate-950/95 shadow-glow backdrop-blur-xl transition-transform duration-300 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex items-start justify-between gap-3 border-b border-white/10 bg-gradient-to-r from-cyan-500/15 via-cyan-500/5 to-transparent px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-cyan-200/80">Live event log</p>
            <h2 className="mt-1 font-display text-2xl text-white">Audit trail</h2>
            <p className="mt-1 text-xs text-slate-400">{events.length} events captured</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-200 transition hover:bg-white/10"
          >
            Close
          </button>
        </header>

        <div ref={scrollerRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {events.length ? (
            events.map((event, index) => {
              const interactive = Boolean(onSelect && (event.incident || event.incidentId || event.lat !== undefined));
              const handleClick = () => {
                if (interactive) {
                  onSelect(event);
                }
              };
              return (
                <article
                  key={`${event.streamId || event.timestamp || index}-${index}`}
                  onClick={handleClick}
                  role={interactive ? "button" : undefined}
                  tabIndex={interactive ? 0 : undefined}
                  onKeyDown={interactive ? (keyEvent) => { if (keyEvent.key === "Enter" || keyEvent.key === " ") { keyEvent.preventDefault(); handleClick(); } } : undefined}
                  className={`rounded-2xl border px-4 py-3 text-sm transition ${eventTone(event)} ${interactive ? "cursor-pointer hover:border-white/30 hover:brightness-110" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.24em] opacity-80">
                    <span>{event.type || event.channel || "event"}</span>
                    <span>{event.timestamp ? new Date(Number(event.timestamp)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "live"}</span>
                  </div>
                  <div className="mt-2 font-semibold text-white">
                    {event.description || event.message || event.userId || event.incidentId || "Activity recorded"}
                  </div>
                  {event.category ? <div className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-300">{event.category}</div> : null}
                </article>
              );
            })
          ) : (
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-slate-400">
              No events yet. Activity from the live stream will appear here.
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
