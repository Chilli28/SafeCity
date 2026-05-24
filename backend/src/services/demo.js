const crypto = require("crypto");

const { reportIncident } = require("./incidents");
const { isValkeyAvailable } = require("../valkey/client");

const DEMO_SEEDS = [
  {
    lat: 17.4156,
    lng: 78.4347,
    description: "Heavy flooding near Botanical Garden underpass",
    category: "flood",
    severity: 4
  },
  {
    lat: 17.4399,
    lng: 78.3489,
    description: "Multi-vehicle accident on Gachibowli flyover",
    category: "accident",
    severity: 5
  },
  {
    lat: 17.4486,
    lng: 78.3908,
    description: "Power outage affecting 3 blocks in Kondapur",
    category: "power",
    severity: 2
  },
  {
    lat: 17.4290,
    lng: 78.3680,
    description: "Road blocked due to waterlogging in Madhapur",
    category: "road",
    severity: 3
  },
  {
    lat: 17.3616,
    lng: 78.4747,
    description: "Large crowd surge at Charminar",
    category: "crowd",
    severity: 3
  }
];

function demoIncidentId(seed) {
  return crypto.createHash("sha1").update(`${seed.description}:${seed.lat}:${seed.lng}`).digest("hex").slice(0, 16);
}

async function seedDemoIncidents({ sessionToken }) {
  const incidents = [];

  for (const seed of DEMO_SEEDS) {
    const incidentId = demoIncidentId(seed);
    const result = await reportIncident({
      ...seed,
      source: "demo",
      incidentId,
      sessionToken,
      severity: seed.severity
    });
    incidents.push(result.incident);
  }

  if (isValkeyAvailable()) {
    try {
      const { getClient } = require("../valkey/client");
      await getClient().set("demo:mode:active", "1", "EX", 3600);
    } catch (error) {
      // Ignore if Valkey is not available.
    }
  }
  return incidents;
}

module.exports = {
  DEMO_SEEDS,
  seedDemoIncidents
};
