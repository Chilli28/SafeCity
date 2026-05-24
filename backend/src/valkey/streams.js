const { getClient, rawCall, isValkeyAvailable, setValkeyAvailable } = require("./client");
const runtimeStore = require("../services/runtime-store");

const INCIDENT_STREAM = "stream:incidents";
const PANIC_STREAM = "stream:panic";
const CONSUMER_GROUP = "workers";

function parseStreamEntry(entry) {
  const [id, fields] = entry;
  const record = { streamId: id };
  for (let index = 0; index < fields.length; index += 2) {
    record[fields[index]] = fields[index + 1];
  }
  return record;
}

async function ensureIncidentStreamGroup() {
  if (!isValkeyAvailable()) {
    return;
  }

  try {
    await rawCall(getClient(), "XGROUP", "CREATE", INCIDENT_STREAM, CONSUMER_GROUP, "$", "MKSTREAM");
  } catch (error) {
    if (!/BUSYGROUP/i.test(error.message)) {
      setValkeyAvailable(false);
    }
  }
}

async function appendIncidentStream(payload) {
  if (!isValkeyAvailable()) {
    return runtimeStore.recordIncidentStream(payload);
  }

  return getClient().xadd(
    INCIDENT_STREAM,
    "*",
    "incidentId",
    payload.incidentId,
    "description",
    payload.description,
    "category",
    payload.category,
    "lat",
    String(payload.lat),
    "lng",
    String(payload.lng),
    "severity",
    String(payload.severity),
    "timestamp",
    String(payload.timestamp),
    "source",
    payload.source || "user"
  );
}

async function appendPanicStream(payload) {
  if (!isValkeyAvailable()) {
    return runtimeStore.recordPanicStream(payload);
  }

  return getClient().xadd(
    PANIC_STREAM,
    "*",
    "userId",
    payload.userId,
    "lat",
    String(payload.lat),
    "lng",
    String(payload.lng),
    "timestamp",
    String(payload.timestamp),
    "sessionToken",
    payload.sessionToken || ""
  );
}

async function startIncidentWorker(onRecord) {
  if (!isValkeyAvailable()) {
    return;
  }

  await ensureIncidentStreamGroup();
  const consumerId = `worker-${process.pid}`;

  const pump = async () => {
    try {
      const response = await rawCall(
        getClient(),
        "XREADGROUP",
        "GROUP",
        CONSUMER_GROUP,
        consumerId,
        "BLOCK",
        "5000",
        "COUNT",
        "10",
        "STREAMS",
        INCIDENT_STREAM,
        ">"
      );

      if (Array.isArray(response)) {
        for (const [, entries] of response) {
          for (const entry of entries) {
            const record = parseStreamEntry(entry);
            if (typeof onRecord === "function") {
              await onRecord(record);
            }
            await rawCall(getClient(), "XACK", INCIDENT_STREAM, CONSUMER_GROUP, record.streamId);
          }
        }
      }
    } catch (error) {
      console.error("Incident worker error:", error.message);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }

    setImmediate(pump);
  };

  pump().catch((error) => console.error(error));
}

async function loadRecentEvents(limit = 25) {
  if (!isValkeyAvailable()) {
    return runtimeStore.loadRecentEvents(limit);
  }

  const incidentEvents = await getClient().xrevrange(INCIDENT_STREAM, "+", "-", "COUNT", Number(limit));
  const panicEvents = await getClient().xrevrange(PANIC_STREAM, "+", "-", "COUNT", Number(limit));

  const formattedIncidents = Array.isArray(incidentEvents)
    ? incidentEvents.map((entry) => ({ type: "incident", ...parseStreamEntry(entry) }))
    : [];
  const formattedPanic = Array.isArray(panicEvents)
    ? panicEvents.map((entry) => ({ type: "panic", ...parseStreamEntry(entry) }))
    : [];

  return [...formattedIncidents, ...formattedPanic]
    .sort((left, right) => Number(right.timestamp || 0) - Number(left.timestamp || 0))
    .slice(0, limit);
}

async function getStreamLengths() {
  if (!isValkeyAvailable()) {
    return runtimeStore.calculateStreamLengths();
  }

  const incidentLength = Number(await getClient().xlen(INCIDENT_STREAM));
  const panicLength = Number(await getClient().xlen(PANIC_STREAM));
  return {
    incidentLength,
    panicLength,
    total: incidentLength + panicLength
  };
}

module.exports = {
  INCIDENT_STREAM,
  PANIC_STREAM,
  CONSUMER_GROUP,
  ensureIncidentStreamGroup,
  appendIncidentStream,
  appendPanicStream,
  startIncidentWorker,
  loadRecentEvents,
  getStreamLengths
};
