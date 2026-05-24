const crypto = require("crypto");

const { generateEmbedding } = require("./embeddings");
const { encodeGeohash } = require("../valkey/geohash");
const { addIncidentLocation, searchNearbyIncidents } = require("../valkey/geo");
const { appendIncidentStream } = require("../valkey/streams");
const { addIncidentSeverity, getMostCriticalIncidents } = require("../valkey/sorted-sets");
const { ensureIncidentSearchIndex, storeIncidentIncidentRecord, searchSimilarIncidents } = require("../valkey/search");
const { publishAlert } = require("./pubsub");
const { markRecipientNotified, wasRecipientNotified, incrementSuppressionCount } = require("../valkey/bloom");
const { setLastAlert } = require("./user-state");
const { isValkeyAvailable } = require("../valkey/client");
const runtimeStore = require("./runtime-store");

function inferSeverity(category, description) {
  const lowerCategory = String(category || "general").toLowerCase();
  const lowerDescription = String(description || "").toLowerCase();
  const categorySeverities = {
    accident: 5,
    flood: 4,
    power: 2,
    road: 3,
    crowd: 3,
    general: 2
  };
  let severity = categorySeverities[lowerCategory] || 2;

  if (/multi-vehicle|major|severe|heavy|life-threatening/.test(lowerDescription)) {
    severity += 1;
  }
  if (/blocked|surge|outage|flooding|waterlogging/.test(lowerDescription)) {
    severity += 0.5;
  }

  return Math.min(5, Math.max(1, Math.round(severity)));
}

function createIncidentId(seed) {
  return crypto.createHash("sha1").update(seed).digest("hex").slice(0, 16);
}

async function loadIncidentRecord(incidentId) {
  const { fetchIncidentById } = require("../valkey/search");
  return fetchIncidentById(incidentId);
}

async function reportIncident({
  description,
  category,
  lat,
  lng,
  source = "user",
  incidentId,
  sessionToken,
  userId,
  severity: providedSeverity
}) {
  if (!isValkeyAvailable()) {
    const timestamp = Date.now();
    const normalizedCategory = String(category || "general").toLowerCase();
    const resolvedId = incidentId || createIncidentId(`${description}:${lat}:${lng}:${category}:${timestamp}`);
    const embedding = await generateEmbedding(description);
    const severity = Number.isFinite(Number(providedSeverity))
      ? Math.min(5, Math.max(1, Number(providedSeverity)))
      : inferSeverity(normalizedCategory, description);
    const incident = runtimeStore.upsertIncident({
      id: resolvedId,
      description,
      category: normalizedCategory,
      lat,
      lng,
      timestamp,
      severity,
      source
    });

    runtimeStore.recordIncidentStream({
      incidentId: resolvedId,
      description,
      category: normalizedCategory,
      lat,
      lng,
      severity,
      timestamp,
      source
    });
    runtimeStore.addIncidentSeverity({ id: resolvedId, severity, timestamp });
    await publishAlert("alerts:global", {
      type: "incident.created",
      source,
      clusterKey: `memory:${normalizedCategory}:${resolvedId}`,
      zoneKey: `memory:${resolvedId}`,
      incident,
      similarIncidents: runtimeStore.searchSimilarIncidents(description, 3).incidents.filter((item) => item.id !== resolvedId),
      timestamp
    });

    if (sessionToken) {
      await setLastAlert(userId || sessionToken, sessionToken);
    }

    return {
      incident,
      similarIncidents: runtimeStore.searchSimilarIncidents(description, 3).incidents.filter((item) => item.id !== resolvedId),
      zoneKey: `memory:${resolvedId}`,
      severity,
      confirmation: "Your report is live"
    };
  }

  try {
    await ensureIncidentSearchIndex();
  } catch (error) {
    // Continue without vector indexing if the server does not provide that module.
  }

  const timestamp = Date.now();
  const normalizedCategory = String(category || "general").toLowerCase();
  const resolvedId = incidentId || createIncidentId(`${description}:${lat}:${lng}:${category}:${timestamp}`);
  const incidentKey = `incident:${resolvedId}`;

  const existingRecord = await loadIncidentRecord(resolvedId);
  if (existingRecord) {
    return {
      incident: existingRecord,
      similarIncidents: await searchSimilarIncidents(description, 3).then((result) => result.incidents.filter((item) => item.id !== resolvedId)),
      confirmation: "Incident already exists"
    };
  }

  const embedding = await generateEmbedding(description);
  const severity = Number.isFinite(Number(providedSeverity))
    ? Math.min(5, Math.max(1, Number(providedSeverity)))
    : inferSeverity(normalizedCategory, description);

  await appendIncidentStream({
    incidentId: resolvedId,
    description,
    category: normalizedCategory,
    lat,
    lng,
    severity,
    timestamp,
    source
  });

  await addIncidentLocation(resolvedId, lat, lng);
  await storeIncidentIncidentRecord({
    incidentId: resolvedId,
    description,
    category: normalizedCategory,
    lat,
    lng,
    timestamp,
    severity,
    embedding,
    source
  });
  await addIncidentSeverity({ id: resolvedId, severity, timestamp });

  if (sessionToken) {
    await setLastAlert(userId || sessionToken, sessionToken);
  }

  const similarResponse = await searchSimilarIncidents(description, 3);
  const similarIncidents = similarResponse.incidents.filter((incident) => incident.id !== resolvedId);
  const zoneKey = encodeGeohash(Number(lat), Number(lng), 5);
  const clusterKey = `incident-cluster:${zoneKey}:${normalizedCategory}`;

  if (sessionToken) {
    const alreadyNotified = await wasRecipientNotified(clusterKey, sessionToken);
    if (alreadyNotified) {
      await incrementSuppressionCount();
    } else {
      await markRecipientNotified(clusterKey, sessionToken);
    }
  }

  const incident = await loadIncidentRecord(resolvedId);
  await publishAlert("alerts:global", {
    type: "incident.created",
    source,
    clusterKey,
    zoneKey,
    incident,
    similarIncidents,
    timestamp
  });
  await publishAlert(`alerts:zone:${zoneKey}`, {
    type: "incident.zone",
    source,
    clusterKey,
    zoneKey,
    incident,
    timestamp
  });

  return {
    incident,
    similarIncidents,
    zoneKey,
    severity,
    confirmation: "Your report is live"
  };
}

async function getNearbyIncidents({ lat, lng, radius }) {
  if (!isValkeyAvailable()) {
    return runtimeStore.searchNearbyIncidents(lat, lng, radius, 50).map((item) => ({
      ...runtimeStore.fetchIncidentById(item.id),
      distanceKm: item.distanceKm,
      lat: item.lat,
      lng: item.lng
    })).filter(Boolean);
  }

  const incidents = await searchNearbyIncidents(lat, lng, radius, 50);
  const detailed = [];

  for (const item of incidents) {
    const incident = await loadIncidentRecord(item.id);
    if (incident) {
      detailed.push({
        ...incident,
        distanceKm: item.distanceKm,
        lat: incident.lat,
        lng: incident.lng
      });
    }
  }

  return detailed;
}

async function getCriticalIncidents(limit = 5) {
  if (!isValkeyAvailable()) {
    return runtimeStore.getMostCriticalIncidents(limit);
  }

  return getMostCriticalIncidents(limit);
}

module.exports = {
  inferSeverity,
  createIncidentId,
  reportIncident,
  getNearbyIncidents,
  getCriticalIncidents,
  loadIncidentRecord
};
