const { getClient, isValkeyAvailable, setValkeyAvailable } = require("./client");
const { fetchIncidentById } = require("./search");
const runtimeStore = require("../services/runtime-store");

const INCIDENT_SEVERITY_KEY = "incidents:severity";
const RESPONDER_QUEUE_KEY = "responders:queue";

function calculateSeverityScore(severity, timestamp) {
  const ageMinutes = Math.max((Date.now() - Number(timestamp)) / 60000, 0.1);
  return Number(severity) * (1 / ageMinutes);
}

async function addIncidentSeverity(incident) {
  if (!isValkeyAvailable()) {
    return runtimeStore.addIncidentSeverity(incident);
  }

  const score = calculateSeverityScore(incident.severity, incident.timestamp);
  try {
    await getClient().zadd(INCIDENT_SEVERITY_KEY, score, incident.id);
  } catch (error) {
    setValkeyAvailable(false);
    runtimeStore.addIncidentSeverity(incident);
  }
  return score;
}

async function queueResponders(responders, originLat, originLng) {
  if (!isValkeyAvailable()) {
    return runtimeStore.queueResponders(responders, originLat, originLng);
  }

  const pipeline = getClient().pipeline();
  responders.forEach((responder) => {
    const distanceScore = Number(responder.distanceKm || 0);
    pipeline.zadd(RESPONDER_QUEUE_KEY, distanceScore, responder.id);
  });
  await pipeline.exec();

  return responders.map((responder) => ({
    ...responder,
    etaMinutes: Math.max((Number(responder.distanceKm || 0) / 35) * 60, 1),
    originLat: Number(originLat),
    originLng: Number(originLng)
  }));
}

async function getMostCriticalIncidents(limit = 5) {
  if (!isValkeyAvailable()) {
    return runtimeStore.getMostCriticalIncidents(limit);
  }

  const entries = await getClient().zrevrange(INCIDENT_SEVERITY_KEY, 0, Math.max(limit - 1, 0), "WITHSCORES");
  const incidents = [];

  if (!Array.isArray(entries)) {
    return incidents;
  }

  for (let index = 0; index < entries.length; index += 2) {
    const incidentId = entries[index];
    const score = Number(entries[index + 1]);
    const incident = await fetchIncidentById(incidentId);
    if (incident) {
      incidents.push({ ...incident, score });
    }
  }

  return incidents;
}

async function getHeatmapFeed(limit = 100) {
  if (!isValkeyAvailable()) {
    return runtimeStore.getHeatmapFeed(limit);
  }

  const entries = await getClient().zrevrange(INCIDENT_SEVERITY_KEY, 0, Math.max(limit - 1, 0), "WITHSCORES");
  const points = [];

  if (!Array.isArray(entries)) {
    return points;
  }

  for (let index = 0; index < entries.length; index += 2) {
    const incidentId = entries[index];
    const score = Number(entries[index + 1]);
    const incident = await fetchIncidentById(incidentId);
    if (incident) {
      points.push({ ...incident, score, weight: Math.max(incident.severity, 1) });
    }
  }

  return points;
}

module.exports = {
  INCIDENT_SEVERITY_KEY,
  RESPONDER_QUEUE_KEY,
  calculateSeverityScore,
  addIncidentSeverity,
  queueResponders,
  getMostCriticalIncidents,
  getHeatmapFeed
};
