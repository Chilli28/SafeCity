const rawApiUrl = import.meta.env.VITE_API_URL;

function ensureSessionToken() {
  if (typeof window === "undefined") {
    return "server-session";
  }

  const key = "safecity.sessionToken";
  const existing = window.localStorage.getItem(key);
  if (existing) {
    return existing;
  }

  const created = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `session-${Date.now()}`;
  window.localStorage.setItem(key, created);
  return created;
}

export const SESSION_TOKEN = ensureSessionToken();
export const API_URL = (rawApiUrl || (typeof window !== "undefined" ? window.location.origin.replace(/\/$/, "") : "http://localhost:3000")).replace(/\/$/, "");
export const WS_BASE_URL = API_URL.replace(/^http/, "ws");
