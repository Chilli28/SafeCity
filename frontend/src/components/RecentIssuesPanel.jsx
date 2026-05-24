import { getSeverityScheme } from "../utils/severity";

function formatAge(timestamp) {
  if (!timestamp) {
    return "just now";
  }

  const minutes = Math.max(1, Math.round((Date.now() - Number(timestamp)) / 60000));
  return `${minutes}m ago`;
}

export default function RecentIssuesPanel({ items, onSelect }) {
  return (
    <section className="rounded-[28px] border border-white/10 bg-white/6 p-5 shadow-glow backdrop-blur-xl">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-slate-400">Recent issues dashboard</p>
        <h2 className="mt-1 font-display text-2xl text-white">Recently reported</h2>
      </div>

      <div className="mt-4 space-y-3">
        {items.length ? (
          items.map((incident, index) => {
            const scheme = getSeverityScheme(incident.severity);
            return (
              <button
                key={incident.id}
                type="button"
                onClick={() => onSelect?.(incident)}
                className={`relative flex w-full items-start justify-between gap-4 overflow-hidden rounded-2xl border px-4 py-3 text-left transition ${scheme.cardClass}`}
              >
                <span className={`absolute inset-y-0 left-0 w-1 ${scheme.barClass}`} aria-hidden />
                <div className="pl-2">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-slate-300">
                    <span className="rounded-full border border-white/15 px-2 py-1 text-slate-200">#{index + 1}</span>
                    <span>{incident.category}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] ${scheme.badgeClass}`}>
                      {scheme.label}
                    </span>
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
        ) : (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-400">No reported issues yet.</div>
        )}
      </div>
    </section>
  );
}
