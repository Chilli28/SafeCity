const incidents = new Map();
const responders = new Map();
const incidentStreams = [];
const panicStreams = [];
const recentAlerts = [];
const incidentSeverityScores = new Map();
const notifiedRecipients = new Set();
const userState = new Map();
const activePresence = new Set();
const nearbyCache = new Map();

let suppressionCount = 0;
let nearbyCacheStatus = "MISS";

function distanceKm(latA, lngA, latB, lngB) {
  const earthRadiusKm = 6371;
  const deltaLat = ((Number(latB) - Number(latA)) * Math.PI) / 180;
  const deltaLng = ((Number(lngB) - Number(lngA)) * Math.PI) / 180;
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos((Number(latA) * Math.PI) / 180) * Math.cos((Number(latB) * Math.PI) / 180) * Math.sin(deltaLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeIncident(record) {
  return {
    ...record,
    id: record.id || record.incidentId,
    lat: Number(record.lat),
    lng: Number(record.lng),
    severity: Number(record.severity || 1),
    timestamp: Number(record.timestamp || Date.now()),
    source: record.source || "user"
  };
}

function normalizeResponder(record) {
  return {
    ...record,
    id: record.id,
    lat: Number(record.lat),
    lng: Number(record.lng),
    updatedAt: Number(record.updatedAt || Date.now())
  };
}

function upsertIncident(record) {
  const incident = normalizeIncident(record);
  incidents.set(incident.id, incident);
  incidentSeverityScores.set(incident.id, Number(record.score || record.severity || 1));
  return incident;
}

function upsertResponder(record) {
  const responder = normalizeResponder(record);
  responders.set(responder.id, responder);
  return responder;
}

function recordIncidentStream(payload) {
  const streamId = `memory-incident-${payload.incidentId}-${payload.timestamp || Date.now()}`;
  incidentStreams.push({ streamId, ...payload });
  if (incidentStreams.length > 200) {
    incidentStreams.shift();
  }
  return streamId;
}

function recordPanicStream(payload) {
  const streamId = `memory-panic-${payload.userId}-${payload.timestamp || Date.now()}`;
  panicStreams.push({ streamId, ...payload });
  if (panicStreams.length > 200) {
    panicStreams.shift();
  }
  return streamId;
}

function recordAlert(payload) {
  recentAlerts.unshift({ ...payload, timestamp: Number(payload.timestamp || Date.now()) });
  if (recentAlerts.length > 200) {
    recentAlerts.length = 200;
  }
}

function listIncidents() {
  return Array.from(incidents.values());
}

function listResponders() {
  return Array.from(responders.values());
}

function searchNearbyIncidents(lat, lng, radiusKm, limit = 25) {
  return listIncidents()
    .map((incident) => ({
      id: incident.id,
      distanceKm: distanceKm(lat, lng, incident.lat, incident.lng),
      lat: incident.lat,
      lng: incident.lng
    }))
    .filter((incident) => incident.distanceKm <= Number(radiusKm))
    .sort((left, right) => left.distanceKm - right.distanceKm)
    .slice(0, limit);
}

function searchNearestResponders(lat, lng, radiusKm = 5, limit = 3) {
  return listResponders()
    .map((responder) => ({
      id: responder.id,
      distanceKm: distanceKm(lat, lng, responder.lat, responder.lng),
      lat: responder.lat,
      lng: responder.lng
    }))
    .filter((responder) => responder.distanceKm <= Number(radiusKm))
    .sort((left, right) => left.distanceKm - right.distanceKm)
    .slice(0, limit);
}

function getResponderRecord(responderId) {
  const responder = responders.get(String(responderId));
  return responder ? { ...responder } : null;
}

function searchSimilarIncidents(query, limit = 3) {
  const tokens = String(query || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  const scored = listIncidents()
    .map((incident) => {
      const haystack = `${incident.description} ${incident.category}`.toLowerCase();
      const overlap = tokens.reduce((score, token) => score + (haystack.includes(token) ? 1 : 0), 0);
      return { ...incident, score: overlap };
    })
    .sort((left, right) => Number(right.score || 0) - Number(left.score || 0) || Number(right.timestamp || 0) - Number(left.timestamp || 0))
    .slice(0, limit);

  return { total: scored.length, incidents: scored };
}

function fetchIncidentById(incidentId) {
  const incident = incidents.get(String(incidentId));
  return incident ? { ...incident } : null;
}

function getMostCriticalIncidents(limit = 5) {
  return Array.from(incidents.values())
    .map((incident) => ({
      ...incident,
      score: incidentSeverityScores.get(incident.id) || incident.severity || 0
    }))
    .sort((left, right) => Number(right.score || 0) - Number(left.score || 0) || Number(right.timestamp || 0) - Number(left.timestamp || 0))
    .slice(0, limit);
}

function getHeatmapFeed(limit = 100) {
  return getMostCriticalIncidents(limit).map((incident) => ({
    ...incident,
    weight: Math.max(Number(incident.severity || 1), 1)
  }));
}

function calculateStreamLengths() {
  return {
    incidentLength: incidentStreams.length,
    panicLength: panicStreams.length,
    total: incidentStreams.length + panicStreams.length
  };
}

function loadRecentEvents(limit = 25) {
  const incidentEvents = incidentStreams.map((entry) => ({ type: "incident", ...entry }));
  const panicEvents = panicStreams.map((entry) => ({ type: "panic", ...entry }));
  return [...incidentEvents, ...panicEvents]
    .sort((left, right) => Number(right.timestamp || 0) - Number(left.timestamp || 0))
    .slice(0, limit);
}

function ensureRecipientToken(clusterKey, recipientId) {
  return `${clusterKey}:${recipientId}`;
}

function wasRecipientNotified(clusterKey, recipientId) {
  return notifiedRecipients.has(ensureRecipientToken(clusterKey, recipientId));
}

function markRecipientNotified(clusterKey, recipientId) {
  notifiedRecipients.add(ensureRecipientToken(clusterKey, recipientId));
}

function incrementSuppressionCount() {
  suppressionCount += 1;
  return suppressionCount;
}

function getSuppressionCount() {
  return suppressionCount;
}

function setSessionToken(userId, sessionToken) {
  if (!sessionToken) {
    return;
  }
  const current = userState.get(String(userId)) || {};
  userState.set(String(userId), { ...current, sessionToken });
}

function setLastAlert(userId, sessionToken) {
  const current = userState.get(String(userId)) || {};
  userState.set(String(userId), {
    ...current,
    lastAlert: Date.now(),
    sessionToken: sessionToken || current.sessionToken || ""
  });
}

function setPanicCooldown(userId, sessionToken) {
  const current = userState.get(String(userId)) || {};
  userState.set(String(userId), {
    ...current,
    panicCooldownUntil: Date.now() + 30000,
    sessionToken: sessionToken || current.sessionToken || ""
  });
}

function hasActivePanicCooldown(userId) {
  const current = userState.get(String(userId));
  return Boolean(current && current.panicCooldownUntil && current.panicCooldownUntil > Date.now());
}

function addIncidentSeverity(incident) {
  const score = Number(incident.severity || 0);
  incidentSeverityScores.set(String(incident.id), score);
  return score;
}

function queueResponders(respondersToQueue, originLat, originLng) {
  return respondersToQueue.map((responder) => ({
    ...responder,
    etaMinutes: Math.max((Number(responder.distanceKm || 0) / 35) * 60, 1),
    originLat: Number(originLat),
    originLng: Number(originLng)
  }));
}

function addPresence(userId) {
  if (!userId) {
    return;
  }
  activePresence.add(String(userId));
}

function removePresence(userId) {
  if (!userId) {
    return;
  }
  activePresence.delete(String(userId));
}

function getPresenceCount() {
  return activePresence.size;
}

function setNearbyCache(key, payload, ttlMs = 10000) {
  nearbyCache.set(key, {
    payload,
    expiresAt: Date.now() + Number(ttlMs)
  });
  nearbyCacheStatus = "MISS";
}

function getNearbyCache(key) {
  const entry = nearbyCache.get(key);
  if (!entry) {
    nearbyCacheStatus = "MISS";
    return null;
  }

  if (entry.expiresAt <= Date.now()) {
    nearbyCache.delete(key);
    nearbyCacheStatus = "MISS";
    return null;
  }

  nearbyCacheStatus = "HIT";
  return entry.payload;
}

function getNearbyCacheStatus() {
  return nearbyCacheStatus;
}

function setNearbyCacheStatus(status) {
  nearbyCacheStatus = status === "HIT" ? "HIT" : "MISS";
}

module.exports = {
  upsertIncident,
  upsertResponder,
  recordIncidentStream,
  recordPanicStream,
  recordAlert,
  listIncidents,
  listResponders,
  searchNearbyIncidents,
  searchNearestResponders,
  getResponderRecord,
  searchSimilarIncidents,
  fetchIncidentById,
  getMostCriticalIncidents,
  getHeatmapFeed,
  calculateStreamLengths,
  loadRecentEvents,
  wasRecipientNotified,
  markRecipientNotified,
  incrementSuppressionCount,
  getSuppressionCount,
  setSessionToken,
  setLastAlert,
  setPanicCooldown,
  hasActivePanicCooldown,
  addIncidentSeverity,
  queueResponders,
  distanceKm,
  addPresence,
  removePresence,
  getPresenceCount,
  setNearbyCache,
  getNearbyCache,
  getNearbyCacheStatus,
  setNearbyCacheStatus
};