const { getClient, isValkeyAvailable } = require("../valkey/client");
const runtimeStore = require("./runtime-store");

const PRESENCE_KEY = "presence:active";

async function addActivePresence(userId) {
  if (!userId) {
    return;
  }

  if (!isValkeyAvailable()) {
    runtimeStore.addPresence(userId);
    return;
  }

  try {
    await getClient().sadd(PRESENCE_KEY, String(userId));
    await getClient().expire(PRESENCE_KEY, 300);
  } catch (error) {
    runtimeStore.addPresence(userId);
  }
}

async function removeActivePresence(userId) {
  if (!userId) {
    return;
  }

  if (!isValkeyAvailable()) {
    runtimeStore.removePresence(userId);
    return;
  }

  try {
    await getClient().srem(PRESENCE_KEY, String(userId));
  } catch (error) {
    runtimeStore.removePresence(userId);
  }
}

async function getActivePresenceCount() {
  if (!isValkeyAvailable()) {
    return runtimeStore.getPresenceCount();
  }

  try {
    return Number(await getClient().scard(PRESENCE_KEY));
  } catch (error) {
    return runtimeStore.getPresenceCount();
  }
}

module.exports = {
  PRESENCE_KEY,
  addActivePresence,
  removeActivePresence,
  getActivePresenceCount
};