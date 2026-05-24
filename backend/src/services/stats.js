const { getClient } = require("../valkey/client");
const { getSuppressionCount } = require("../valkey/bloom");
const { getStreamLengths, loadRecentEvents } = require("../valkey/streams");
const runtimeStore = require("./runtime-store");
const { isValkeyAvailable } = require("../valkey/client");
const { getActivePresenceCount } = require("./presence");
const { getNearbyCacheStatus } = require("./nearby-cache");

async function getStatsSnapshot() {
  if (!isValkeyAvailable()) {
    return {
      suppressedAlerts: runtimeStore.getSuppressionCount(),
      streamLength: runtimeStore.calculateStreamLengths().total,
      activeIncidents: runtimeStore.getMostCriticalIncidents(1000).length,
      respondersOnline: runtimeStore.listResponders().length,
      presenceCount: runtimeStore.getPresenceCount(),
      nearbyCacheStatus: runtimeStore.getNearbyCacheStatus(),
      incidentStreamLength: runtimeStore.calculateStreamLengths().incidentLength,
      panicStreamLength: runtimeStore.calculateStreamLengths().panicLength,
      recentEvents: runtimeStore.loadRecentEvents(20)
    };
  }

  const [suppressedAlerts, streamLengths, recentEvents, activeIncidents, respondersOnline, presenceCount] = await Promise.all([
    getSuppressionCount(),
    getStreamLengths(),
    loadRecentEvents(20),
    getClient().zcard("incidents:severity"),
    getClient().zcard("responders:geo"),
    getActivePresenceCount()
  ]);

  return {
    suppressedAlerts,
    streamLength: streamLengths.total,
    activeIncidents: Number(activeIncidents || 0),
    respondersOnline: Number(respondersOnline || 0),
    presenceCount: Number(presenceCount || 0),
    nearbyCacheStatus: getNearbyCacheStatus(),
    incidentStreamLength: streamLengths.incidentLength,
    panicStreamLength: streamLengths.panicLength,
    recentEvents
  };
}

module.exports = {
  getStatsSnapshot
};
