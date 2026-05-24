const { getClient, rawCall, isValkeyAvailable } = require("../valkey/client");
const runtimeStore = require("./runtime-store");

function userKey(userId) {
  return `user:${userId}`;
}

async function setSessionToken(userId, sessionToken) {
  if (!sessionToken) {
    return;
  }
  if (!isValkeyAvailable()) {
    runtimeStore.setSessionToken(userId, sessionToken);
    return;
  }
  await getClient().hset(userKey(userId), "sessionToken", sessionToken);
}

async function setLastAlert(userId, sessionToken) {
  if (!isValkeyAvailable()) {
    runtimeStore.setLastAlert(userId, sessionToken);
    return;
  }

  const key = userKey(userId);
  const timestamp = String(Date.now());
  await getClient().hset(key, "lastAlert", timestamp, "sessionToken", sessionToken || "");
  try {
    await rawCall(getClient(), "HEXPIRE", key, "30", "FIELDS", "1", "lastAlert");
  } catch (error) {
    // Optional on local Valkey builds.
  }
}

async function setPanicCooldown(userId, sessionToken) {
  if (!isValkeyAvailable()) {
    runtimeStore.setPanicCooldown(userId, sessionToken);
    return;
  }

  const key = userKey(userId);
  await getClient().hset(key, "panicCooldown", "1", "sessionToken", sessionToken || "");
  try {
    await rawCall(getClient(), "HEXPIRE", key, "30", "FIELDS", "1", "panicCooldown");
  } catch (error) {
    // Optional on local Valkey builds.
  }
}

async function hasActivePanicCooldown(userId) {
  if (!isValkeyAvailable()) {
    return runtimeStore.hasActivePanicCooldown(userId);
  }

  const value = await getClient().hget(userKey(userId), "panicCooldown");
  return Boolean(value);
}

module.exports = {
  userKey,
  setSessionToken,
  setLastAlert,
  setPanicCooldown,
  hasActivePanicCooldown
};
