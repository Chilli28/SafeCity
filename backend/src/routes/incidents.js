const express = require("express");

const { reportIncident, getNearbyIncidents } = require("../services/incidents");
const { searchSimilarIncidents } = require("../valkey/search");
const { createRateLimiter } = require("../middleware/rateLimiter");
const { makeNearbyCacheKey, getNearbyCache, setNearbyCache, setNearbyCacheStatus, getCacheTtlSeconds } = require("../services/nearby-cache");

const router = express.Router();
const incidentRateLimiter = createRateLimiter({
  keyPrefix: "rate:incidents",
  windowMs: 60 * 1000,
  maxRequests: 5,
  message: "Too many incident reports. Try again in a minute."
});

function parseNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

router.post("/incidents", incidentRateLimiter, async (req, res) => {
  try {
    const { description, category, lat, lng } = req.body || {};
    if (!description || !category || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: "description, category, lat and lng are required" });
    }

    const result = await reportIncident({
      description,
      category,
      lat: parseNumber(lat),
      lng: parseNumber(lng),
      sessionToken: req.header("x-session-token") || "",
      userId: req.body.userId || req.header("x-session-token") || ""
    });

    res.json(result);
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message });
  }
});

router.get("/incidents/nearby", async (req, res) => {
  try {
    const lat = parseNumber(req.query.lat);
    const lng = parseNumber(req.query.lng);
    const radius = parseNumber(req.query.radius) || 5;

    if (lat === null || lng === null) {
      return res.status(400).json({ error: "lat and lng are required" });
    }

    const cacheKey = makeNearbyCacheKey(lat, lng);
    const cachedResult = await getNearbyCache(cacheKey);

    if (cachedResult) {
      setNearbyCacheStatus("HIT");
      res.setHeader("X-Cache", "HIT");
      return res.json({ ...cachedResult, cacheStatus: "HIT" });
    }

    const incidents = await getNearbyIncidents({ lat, lng, radius });
    const payload = { incidents, cacheStatus: "MISS", cacheTtlSeconds: getCacheTtlSeconds() };
    await setNearbyCache(cacheKey, payload);
    setNearbyCacheStatus("MISS");
    res.setHeader("X-Cache", "MISS");
    res.json(payload);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get("/incidents/similar", async (req, res) => {
  try {
    const query = String(req.query.query || "").trim();
    if (!query) {
      return res.status(400).json({ error: "query is required" });
    }

    const similar = await searchSimilarIncidents(query, 3);
    res.json(similar);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
