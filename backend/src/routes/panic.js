const express = require("express");

const { triggerPanic } = require("../services/panic");
const { createRateLimiter } = require("../middleware/rateLimiter");

const router = express.Router();
const panicRateLimiter = createRateLimiter({
  keyPrefix: "rate:panic",
  windowMs: 60 * 1000,
  maxRequests: 3,
  message: "Too many panic alerts. Try again in a minute."
});

function parseNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

router.post("/panic", panicRateLimiter, async (req, res) => {
  try {
    const { userId, lat, lng } = req.body || {};
    if (!userId || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: "userId, lat and lng are required" });
    }

    const result = await triggerPanic({
      userId: String(userId),
      lat: parseNumber(lat),
      lng: parseNumber(lng),
      sessionToken: req.header("x-session-token") || ""
    });

    res.json(result);
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message });
  }
});

module.exports = router;
