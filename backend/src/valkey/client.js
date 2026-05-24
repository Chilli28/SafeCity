const Valkey = require("iovalkey");

let sharedClient;
let pubSubClient;
let valkeyAvailable = false;

function getConnectionString() {
  return process.env.VALKEY_URL || "redis://127.0.0.1:6379";
}

function createOptions(connectionString) {
  const useTls = String(connectionString || "").startsWith("rediss://");

  return {
    ...(useTls ? { tls: {} } : {}),
    retryStrategy(times) {
      return Math.min(100 * 2 ** times, 5000);
    },
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
    showFriendlyErrorStack: process.env.NODE_ENV !== "production"
  };
}

function createClientInstance() {
  const connectionString = getConnectionString();
  return new Valkey(connectionString, createOptions(connectionString));
}

function getClient() {
  if (!sharedClient) {
    sharedClient = createClientInstance();
    sharedClient.on("error", () => {});
  }
  return sharedClient;
}

function getPubSubClient() {
  if (!pubSubClient) {
    pubSubClient = createClientInstance();
    pubSubClient.on("error", () => {});
  }
  return pubSubClient;
}

function setValkeyAvailable(nextValue) {
  valkeyAvailable = Boolean(nextValue);
}

function isValkeyAvailable() {
  return valkeyAvailable;
}

async function ensureReady(client = getClient()) {
  if (client.status === "ready") {
    valkeyAvailable = true;
    return client;
  }
  await client.ping();
  valkeyAvailable = true;
  return client;
}

async function probeValkey(timeoutMs = 2000) {
  try {
    await Promise.race([
      ensureReady(getClient()),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Valkey probe timed out")), timeoutMs))
    ]);
    valkeyAvailable = true;
    return true;
  } catch (error) {
    valkeyAvailable = false;
    return false;
  }
}

async function rawCall(client, command, ...args) {
  return client.call(command, ...args);
}

module.exports = {
  getClient,
  getPubSubClient,
  ensureReady,
  rawCall,
  isValkeyAvailable,
  setValkeyAvailable,
  probeValkey
};
