const { getClient, rawCall, isValkeyAvailable } = require("./client");
const runtimeStore = require("../services/runtime-store");

const INDEX_NAME = "idx:incidents";
const VECTOR_DIMENSION = 1536;

function toFloatBuffer(embedding) {
  return Buffer.from(new Float32Array(embedding).buffer);
}

function parseSearchHash(fields) {
  const record = {};
  for (let index = 0; index < fields.length; index += 2) {
    const key = fields[index];
    const value = fields[index + 1];
    record[key] = Buffer.isBuffer(value) ? value : value;
  }
  return record;
}

function hydrateIncident(record) {
  return {
    id: record.id,
    description: record.description || "",
    category: record.category || "general",
    lat: Number(record.lat),
    lng: Number(record.lng),
    timestamp: Number(record.timestamp),
    severity: Number(record.severity),
    vector: record.vector ? JSON.parse(record.vector) : [],
    source: record.source || "user"
  };
}

async function ensureIncidentSearchIndex() {
  if (!isValkeyAvailable()) {
    return;
  }

  try {
    await rawCall(
      getClient(),
      "FT.CREATE",
      INDEX_NAME,
      "ON",
      "HASH",
      "PREFIX",
      "1",
      "incident:",
      "SCHEMA",
      "description",
      "TEXT",
      "category",
      "TAG",
      "lat",
      "NUMERIC",
      "SORTABLE",
      "lng",
      "NUMERIC",
      "SORTABLE",
      "timestamp",
      "NUMERIC",
      "SORTABLE",
      "severity",
      "NUMERIC",
      "SORTABLE",
      "vector_blob",
      "VECTOR",
      "HNSW",
      "6",
      "TYPE",
      "FLOAT32",
      "DIM",
      String(VECTOR_DIMENSION),
      "DISTANCE_METRIC",
      "COSINE"
    );
  } catch (error) {
    if (!/already exists/i.test(error.message)) {
      return;
    }
  }
}

async function storeIncidentIncidentRecord({ incidentId, description, category, lat, lng, timestamp, severity, embedding, source }) {
  if (!isValkeyAvailable()) {
    runtimeStore.upsertIncident({ id: incidentId, description, category, lat, lng, timestamp, severity, source });
    return;
  }

  const vector = JSON.stringify(embedding);
  const vectorBlob = toFloatBuffer(embedding);
  const incidentKey = `incident:${incidentId}`;

  await getClient().hset(
    incidentKey,
    "id",
    incidentId,
    "description",
    description,
    "category",
    category,
    "lat",
    String(lat),
    "lng",
    String(lng),
    "timestamp",
    String(timestamp),
    "severity",
    String(severity),
    "vector",
    vector,
    "vector_blob",
    vectorBlob,
    "source",
    source || "user"
  );

  await getClient().expire(incidentKey, 60 * 60 * 24);
}

async function searchSimilarIncidents(query, limit = 3) {
  const { generateEmbedding } = require("../services/embeddings");
  if (!isValkeyAvailable()) {
    return runtimeStore.searchSimilarIncidents(query, limit);
  }

  await ensureIncidentSearchIndex();
  const embedding = await generateEmbedding(query);
  const queryVector = toFloatBuffer(embedding);

  try {
    const result = await rawCall(
      getClient(),
      "FT.SEARCH",
      INDEX_NAME,
      `*=>[KNN ${limit} @vector_blob $query_vector AS score]`,
      "PARAMS",
      "2",
      "query_vector",
      queryVector,
      "SORTBY",
      "score",
      "RETURN",
      "8",
      "id",
      "description",
      "category",
      "lat",
      "lng",
      "timestamp",
      "severity",
      "vector",
      "DIALECT",
      "2"
    );

    const matches = [];
    const total = Number(result[0] || 0);

    for (let index = 1; index < result.length; index += 2) {
      const key = result[index];
      const fields = result[index + 1];
      const parsed = parseSearchHash(fields);
      const incident = hydrateIncident({ id: String(key).replace(/^incident:/, ""), ...parsed });
      matches.push({ ...incident, score: Number(parsed.score || 0) });
    }

    return { total, incidents: matches.slice(0, limit) };
  } catch (error) {
    return runtimeStore.searchSimilarIncidents(query, limit);
  }
}

async function fetchIncidentById(incidentId) {
  if (!isValkeyAvailable()) {
    return runtimeStore.fetchIncidentById(incidentId);
  }

  const record = await getClient().hgetall(`incident:${incidentId}`);
  if (!record || !record.id) {
    return null;
  }
  return hydrateIncident(record);
}

async function searchIncidentVectorById(incidentId, limit = 3) {
  if (!isValkeyAvailable()) {
    return runtimeStore.searchSimilarIncidents(runtimeStore.fetchIncidentById(incidentId)?.description || "", limit).incidents;
  }

  const incident = await fetchIncidentById(incidentId);
  if (!incident) {
    return [];
  }
  const result = await searchSimilarIncidents(incident.description, limit + 1);
  return result.incidents.filter((item) => item.id !== incidentId).slice(0, limit);
}

module.exports = {
  INDEX_NAME,
  ensureIncidentSearchIndex,
  storeIncidentIncidentRecord,
  searchSimilarIncidents,
  fetchIncidentById,
  searchIncidentVectorById
};
