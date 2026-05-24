const crypto = require("crypto");

const { addResponderLocation, searchNearestResponders, getResponderRecord } = require("../valkey/geo");
const { queueResponders } = require("../valkey/sorted-sets");
const { getClient, isValkeyAvailable, setValkeyAvailable } = require("../valkey/client");
const runtimeStore = require("./runtime-store");

function createResponderId(seed = "") {
  return crypto.createHash("sha1").update(seed || crypto.randomUUID()).digest("hex").slice(0, 12);
}

async function registerResponder({ id, name, role, lat, lng }) {
  const responderId = id || createResponderId(`${name || "responder"}:${lat}:${lng}`);
  const timestamp = Date.now();
  const responderKey = `responder:${responderId}`;

  if (!isValkeyAvailable()) {
    return runtimeStore.upsertResponder({
      id: responderId,
      name: name || `Responder ${responderId.slice(0, 4)}`,
      role: role || "responder",
      lat,
      lng,
      updatedAt: timestamp,
      online: 1
    });
  }

  try {
    await addResponderLocation(responderId, lat, lng);
    await getClient().hset(
      responderKey,
      "id",
      responderId,
      "name",
      name || `Responder ${responderId.slice(0, 4)}`,
      "role",
      role || "responder",
      "lat",
      String(lat),
      "lng",
      String(lng),
      "updatedAt",
      String(timestamp),
      "online",
      "1"
    );
    await getClient().expire(responderKey, 60 * 5);
  } catch (error) {
    setValkeyAvailable(false);
    return runtimeStore.upsertResponder({
      id: responderId,
      name: name || `Responder ${responderId.slice(0, 4)}`,
      role: role || "responder",
      lat,
      lng,
      updatedAt: timestamp,
      online: 1
    });
  }

  return getResponderRecord(responderId);
}

async function assignResponders({ userId, lat, lng }) {
  const nearest = await searchNearestResponders(lat, lng, 5, 3);
  const ranked = await queueResponders(nearest, lat, lng);

  const responders = [];
  for (const entry of ranked) {
    const responderRecord = await getResponderRecord(entry.id);
    if (responderRecord) {
      responders.push({
        ...responderRecord,
        distanceKm: Number(entry.distanceKm || 0),
        etaMinutes: Number(entry.etaMinutes || 0)
      });
    }
  }

  return {
    userId,
    responders,
    etaMinutes: responders.length ? Math.min(...responders.map((responder) => responder.etaMinutes)) : null
  };
}

module.exports = {
  registerResponder,
  assignResponders,
  createResponderId
};
