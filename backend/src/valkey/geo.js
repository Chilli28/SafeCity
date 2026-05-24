const { getClient, rawCall, isValkeyAvailable, setValkeyAvailable } = require("./client");
const runtimeStore = require("../services/runtime-store");

const INCIDENT_GEO_KEY = "incidents:geo";
const RESPONDER_GEO_KEY = "responders:geo";

function numberOrNull(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function addIncidentLocation(incidentId, lat, lng) {
  if (!isValkeyAvailable()) {
    runtimeStore.upsertIncident({ id: incidentId, lat, lng, timestamp: Date.now() });
    return;
  }

  try {
    await getClient().geoadd(INCIDENT_GEO_KEY, Number(lng), Number(lat), incidentId);
  } catch (error) {
    setValkeyAvailable(false);
    runtimeStore.upsertIncident({ id: incidentId, lat, lng, timestamp: Date.now() });
  }
}

async function addResponderLocation(responderId, lat, lng) {
  if (!isValkeyAvailable()) {
    runtimeStore.upsertResponder({ id: responderId, lat, lng, updatedAt: Date.now() });
    return;
  }

  try {
    await getClient().geoadd(RESPONDER_GEO_KEY, Number(lng), Number(lat), responderId);
  } catch (error) {
    setValkeyAvailable(false);
    runtimeStore.upsertResponder({ id: responderId, lat, lng, updatedAt: Date.now() });
  }
}

async function searchNearbyIncidents(lat, lng, radiusKm, limit = 25) {
  if (!isValkeyAvailable()) {
    return runtimeStore.searchNearbyIncidents(lat, lng, radiusKm, limit);
  }

  const matches = await rawCall(
    getClient(),
    "GEOSEARCH",
    INCIDENT_GEO_KEY,
    "FROMLONLAT",
    Number(lng),
    Number(lat),
    "BYRADIUS",
    Number(radiusKm),
    "km",
    "WITHDIST",
    "WITHCOORD",
    "COUNT",
    Number(limit),
    "ASC"
  );

  if (!Array.isArray(matches)) {
    return [];
  }

  return matches.map((entry) => {
    if (Array.isArray(entry)) {
      const [id, distance, coordinates] = entry;
      return {
        id,
        distanceKm: numberOrNull(distance),
        lng: numberOrNull(coordinates && coordinates[0]),
        lat: numberOrNull(coordinates && coordinates[1])
      };
    }

    return { id: entry, distanceKm: null, lng: null, lat: null };
  });
}

async function searchNearestResponders(lat, lng, radiusKm = 5, limit = 3) {
  if (!isValkeyAvailable()) {
    return runtimeStore.searchNearestResponders(lat, lng, radiusKm, limit);
  }

  const rawMatches = await rawCall(
    getClient(),
    "GEOSEARCH",
    RESPONDER_GEO_KEY,
    "FROMLONLAT",
    Number(lng),
    Number(lat),
    "BYRADIUS",
    Number(radiusKm),
    "km",
    "WITHDIST",
    "WITHCOORD",
    "COUNT",
    Number(limit),
    "ASC"
  );

  if (!Array.isArray(rawMatches)) {
    return [];
  }

  const responders = [];

  for (const entry of rawMatches) {
    const responderId = Array.isArray(entry) ? entry[0] : entry;
    const responderKey = `responder:${responderId}`;
    const exists = await getClient().exists(responderKey);
    if (!exists) {
      continue;
    }

    if (Array.isArray(entry)) {
      responders.push({
        id: responderId,
        distanceKm: numberOrNull(entry[1]),
        lng: numberOrNull(entry[2] && entry[2][0]),
        lat: numberOrNull(entry[2] && entry[2][1])
      });
    } else {
      responders.push({ id: responderId, distanceKm: null, lng: null, lat: null });
    }
  }

  return responders.slice(0, limit);
}

async function getResponderRecord(responderId) {
  if (!isValkeyAvailable()) {
    return runtimeStore.getResponderRecord(responderId);
  }

  const record = await getClient().hgetall(`responder:${responderId}`);
  if (!record || !record.id) {
    return null;
  }

  return {
    id: record.id,
    name: record.name || `Responder ${String(responderId).slice(0, 6)}`,
    role: record.role || "responder",
    lat: numberOrNull(record.lat),
    lng: numberOrNull(record.lng),
    updatedAt: numberOrNull(record.updatedAt)
  };
}

module.exports = {
  INCIDENT_GEO_KEY,
  RESPONDER_GEO_KEY,
  addIncidentLocation,
  addResponderLocation,
  searchNearbyIncidents,
  searchNearestResponders,
  getResponderRecord
};
