const { getClient, rawCall, isValkeyAvailable } = require("./client");
const runtimeStore = require("../services/runtime-store");

const FILTER_KEY = "notified:users";
const SUPPRESSION_KEY = "metrics:duplicate_alerts_suppressed";

async function ensureBloomFilter() {
  if (!isValkeyAvailable()) {
    return;
  }

  try {
    await rawCall(getClient(), "BF.RESERVE", FILTER_KEY, "0.01", "10000");
  } catch (error) {
    if (!/exists/i.test(error.message)) {
      return;
    }
  }
}

async function wasRecipientNotified(clusterKey, recipientId) {
  if (!isValkeyAvailable()) {
    return runtimeStore.wasRecipientNotified(clusterKey, recipientId);
  }

  const token = `${clusterKey}:${recipientId}`;
  try {
    const exists = await rawCall(getClient(), "BF.EXISTS", FILTER_KEY, token);
    return Number(exists) === 1;
  } catch (error) {
    return runtimeStore.wasRecipientNotified(clusterKey, recipientId);
  }
}

async function markRecipientNotified(clusterKey, recipientId) {
  if (!isValkeyAvailable()) {
    runtimeStore.markRecipientNotified(clusterKey, recipientId);
    return;
  }

  const token = `${clusterKey}:${recipientId}`;
  try {
    await rawCall(getClient(), "BF.ADD", FILTER_KEY, token);
  } catch (error) {
    runtimeStore.markRecipientNotified(clusterKey, recipientId);
  }
}

async function incrementSuppressionCount() {
  if (!isValkeyAvailable()) {
    return runtimeStore.incrementSuppressionCount();
  }

  try {
    return getClient().incr(SUPPRESSION_KEY);
  } catch (error) {
    return runtimeStore.incrementSuppressionCount();
  }
}

async function getSuppressionCount() {
  if (!isValkeyAvailable()) {
    return runtimeStore.getSuppressionCount();
  }

  try {
    const value = await getClient().get(SUPPRESSION_KEY);
    return Number(value || 0);
  } catch (error) {
    return runtimeStore.getSuppressionCount();
  }
}

module.exports = {
  ensureBloomFilter,
  wasRecipientNotified,
  markRecipientNotified,
  incrementSuppressionCount,
  getSuppressionCount
};
