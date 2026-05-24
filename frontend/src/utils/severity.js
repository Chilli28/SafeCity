// Shared severity color scheme used across the dashboard, priority queue and AI chat cards.
// Levels are clamped to 1..5 to match the backend `inferSeverity` output.

export const SEVERITY_LEVELS = {
  5: {
    label: "Critical",
    badgeClass: "border-red-400/40 bg-red-500/20 text-red-100",
    cardClass: "border-red-500/45 bg-gradient-to-br from-red-600/20 via-red-500/10 to-rose-500/5 hover:border-red-400/70",
    accentClass: "bg-red-500 shadow-[0_0_18px_rgba(248,113,113,0.65)]",
    pillClass: "border-red-400/50 bg-red-500/25 text-red-50",
    barClass: "bg-gradient-to-r from-red-500 to-rose-500"
  },
  4: {
    label: "High",
    badgeClass: "border-orange-400/40 bg-orange-500/20 text-orange-100",
    cardClass: "border-orange-500/40 bg-gradient-to-br from-orange-500/15 via-orange-500/5 to-amber-500/5 hover:border-orange-400/70",
    accentClass: "bg-orange-500 shadow-[0_0_18px_rgba(251,146,60,0.55)]",
    pillClass: "border-orange-400/50 bg-orange-500/25 text-orange-50",
    barClass: "bg-gradient-to-r from-orange-500 to-amber-500"
  },
  3: {
    label: "Elevated",
    badgeClass: "border-amber-400/40 bg-amber-500/20 text-amber-100",
    cardClass: "border-amber-400/40 bg-gradient-to-br from-amber-500/15 via-amber-500/5 to-yellow-500/5 hover:border-amber-300/70",
    accentClass: "bg-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.55)]",
    pillClass: "border-amber-400/50 bg-amber-500/25 text-amber-50",
    barClass: "bg-gradient-to-r from-amber-400 to-yellow-500"
  },
  2: {
    label: "Moderate",
    badgeClass: "border-cyan-400/40 bg-cyan-500/20 text-cyan-100",
    cardClass: "border-cyan-400/35 bg-gradient-to-br from-cyan-500/15 via-cyan-500/5 to-sky-500/5 hover:border-cyan-300/60",
    accentClass: "bg-cyan-400 shadow-[0_0_14px_rgba(34,211,238,0.5)]",
    pillClass: "border-cyan-400/40 bg-cyan-500/20 text-cyan-50",
    barClass: "bg-gradient-to-r from-cyan-400 to-sky-500"
  },
  1: {
    label: "Low",
    badgeClass: "border-emerald-400/40 bg-emerald-500/20 text-emerald-100",
    cardClass: "border-emerald-400/30 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-teal-500/5 hover:border-emerald-300/55",
    accentClass: "bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.5)]",
    pillClass: "border-emerald-400/40 bg-emerald-500/20 text-emerald-50",
    barClass: "bg-gradient-to-r from-emerald-400 to-teal-500"
  }
};

export function clampSeverity(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 1;
  }
  return Math.max(1, Math.min(5, Math.round(numeric)));
}

export function getSeverityScheme(value) {
  const level = clampSeverity(value);
  return { level, ...SEVERITY_LEVELS[level] };
}
