const express = require("express");

const { getStatsSnapshot } = require("../services/stats");
const { getHeatmapFeed } = require("../valkey/sorted-sets");
const { getCriticalIncidents } = require("../services/incidents");

const router = express.Router();

router.get("/stats", async (req, res) => {
  try {
    const snapshot = await getStatsSnapshot();
    const critical = await getCriticalIncidents(5);
    res.json({ ...snapshot, critical });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get("/heatmap", async (req, res) => {
  try {
    const heatmap = await getHeatmapFeed(100);
    res.json({ heatmap });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
