const { getClient, isValkeyAvailable } = require("../valkey/client");
const runtimeStore = require("./runtime-store");

const CACHE_TTL_SECONDS = 10;

function makeNearbyCacheKey(lat, lng) {
  return `cache:nearby:${Math.round(Number(lat) * 100)}:${Math.round(Number(lng) * 100)}`;
}

function getCacheTtlSeconds() {
  return CACHE_TTL_SECONDS;
}

async function getNearbyCache(key) {
  if (!isValkeyAvailable()) {
    return runtimeStore.getNearbyCache(key);
  }

  try {
    const value = await getClient().get(key);
    if (!value) {
      runtimeStore.setNearbyCacheStatus("MISS");
      return null;
    }

    runtimeStore.setNearbyCacheStatus("HIT");
    return JSON.parse(value);
  } catch (error) {
    return runtimeStore.getNearbyCache(key);
  }
}

async function setNearbyCache(key, payload) {
  if (!isValkeyAvailable()) {
    runtimeStore.setNearbyCache(key, payload, CACHE_TTL_SECONDS * 1000);
    return;
  }

  try {
    await getClient().set(key, JSON.stringify(payload), "EX", CACHE_TTL_SECONDS);
    runtimeStore.setNearbyCacheStatus("MISS");
  } catch (error) {
    runtimeStore.setNearbyCache(key, payload, CACHE_TTL_SECONDS * 1000);
  }
}

function getNearbyCacheStatus() {
  return runtimeStore.getNearbyCacheStatus();
}

function setNearbyCacheStatus(status) {
  runtimeStore.setNearbyCacheStatus(status);
}

module.exports = {
  makeNearbyCacheKey,
  getCacheTtlSeconds,
  getNearbyCache,
  setNearbyCache,
  getNearbyCacheStatus,
  setNearbyCacheStatus
};