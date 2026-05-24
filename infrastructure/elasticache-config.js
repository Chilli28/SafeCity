const Valkey = require("iovalkey");

function createValkeyClient() {
  const connectionString = process.env.VALKEY_URL || "rediss://127.0.0.1:6379";

  return new Valkey(connectionString, {
    tls: {},
    retryStrategy(times) {
      return Math.min(100 * 2 ** times, 5000);
    },
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    showFriendlyErrorStack: process.env.NODE_ENV !== "production"
  });
}

module.exports = {
  createValkeyClient
};
