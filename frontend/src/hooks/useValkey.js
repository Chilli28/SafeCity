import { useMemo } from "react";
import { API_URL, SESSION_TOKEN } from "../config";

async function request(path, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_URL}${path}`, {
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Session-Token": SESSION_TOKEN,
        ...(options.headers || {})
      },
      signal: controller.signal,
      ...options
    });

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const data = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      throw new Error(data?.error || data?.message || data || "Request failed");
    }

    return data;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function useValkey() {
  return useMemo(() => ({
    getHealth: () => request("/health", {}, 4000),
    getStats: () => request("/api/stats", {}, 6000),
    getHeatmap: () => request("/api/heatmap", {}, 6000),
    getNearbyIncidents: (lat, lng, radius = 12) => request(`/api/incidents/nearby?lat=${lat}&lng=${lng}&radius=${radius}`, {}, 6000),
    getSimilarIncidents: (query) => request(`/api/incidents/similar?query=${encodeURIComponent(query)}`, {}, 6000),
    reportIncident: (payload) => request("/api/incidents", { method: "POST", body: JSON.stringify(payload) }, 10000),
    triggerPanic: (payload) => request("/api/panic", { method: "POST", body: JSON.stringify(payload) }, 10000),
    registerResponder: (payload) => request("/api/responders/register", { method: "POST", body: JSON.stringify(payload) }, 10000),
    seedDemo: () => request("/api/demo/seed", { method: "POST", body: JSON.stringify({}) }, 10000),
    getEvents: () => request("/api/events", {}, 6000)
  }), []);
}
