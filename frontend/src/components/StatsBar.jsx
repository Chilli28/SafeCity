export default function StatsBar({ stats }) {
  const items = [
    { label: "incidents active", value: stats.activeIncidents ?? 0 },
    { label: "alerts suppressed", value: stats.suppressedAlerts ?? 0 },
    { label: "stream events", value: stats.streamLength ?? 0 },
    { label: "users live", value: `${stats.presenceCount ?? 0} users live` },
    { label: "nearby cache", value: stats.nearbyCacheStatus === "HIT" ? "⚡ Cached" : "🔄 Fresh" }
  ];

  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {items.map((item) => (
        <div key={item.label} className="rounded-[22px] border border-white/10 bg-white/6 px-4 py-4 shadow-glow backdrop-blur-xl">
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">{item.label}</div>
          <div className="mt-2 font-display text-3xl text-white">{item.value}</div>
        </div>
      ))}
    </section>
  );
}
