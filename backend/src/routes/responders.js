const express = require("express");

const { registerResponder } = require("../services/responders");

const router = express.Router();

function parseNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

router.post("/responders/register", async (req, res) => {
  try {
    const { id, name, role, lat, lng } = req.body || {};
    if (lat === undefined || lng === undefined) {
      return res.status(400).json({ error: "lat and lng are required" });
    }

    const responder = await registerResponder({
      id,
      name,
      role,
      lat: parseNumber(lat),
      lng: parseNumber(lng)
    });

    res.json({ responder });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
