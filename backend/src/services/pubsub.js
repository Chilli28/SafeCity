const { getPubSubClient, getClient, rawCall, isValkeyAvailable, setValkeyAvailable } = require("../valkey/client");
const runtimeStore = require("./runtime-store");

const {
  wasRecipientNotified,
  markRecipientNotified,
  incrementSuppressionCount
} = require("../valkey/bloom");

const sockets = new Set();
let bridgeStarted = false;

function safeJsonParse(payload) {
  try {
    return JSON.parse(payload);
  } catch (error) {
    return { raw: payload };
  }
}

function registerSocket(socket, sessionToken) {
  socket.sessionToken = sessionToken || socket.sessionToken || "anonymous";
  sockets.add(socket);
  socket.on("close", () => sockets.delete(socket));
}

function broadcastEvent(event) {
  const payload = JSON.stringify(event);
  for (const socket of sockets) {
    if (socket.readyState !== 1) {
      continue;
    }
    socket.send(payload);
  }
}

async function broadcastToRecipient(socket, event) {
  if (!event.clusterKey) {
    socket.send(JSON.stringify(event));
    return;
  }

  const recipientId = socket.sessionToken || "anonymous";
  if (await wasRecipientNotified(event.clusterKey, recipientId)) {
    await incrementSuppressionCount();
    return;
  }

  await markRecipientNotified(event.clusterKey, recipientId);
  socket.send(JSON.stringify(event));
}

async function publishAlert(channel, payload) {
  const message = JSON.stringify(payload);
  runtimeStore.recordAlert({ channel, ...payload });

  if (!isValkeyAvailable()) {
    broadcastEvent({ channel, ...payload });
    return;
  }

  try {
    await rawCall(getClient(), "PUBLISH", channel, message);
  } catch (error) {
    setValkeyAvailable(false);
    broadcastEvent({ channel, ...payload });
  }
}

function startPubSubBridge() {
  if (bridgeStarted) {
    return;
  }
  bridgeStarted = true;

  if (!isValkeyAvailable()) {
    return;
  }

  const subscriber = getPubSubClient();
  subscriber.psubscribe("alerts:global", "alerts:panic", "alerts:zone:*", (error) => {
    if (error) {
      console.error("Pub/Sub subscription error:", error.message);
    }
  });

  subscriber.on("pmessage", async (pattern, channel, message) => {
    const payload = safeJsonParse(message);
    const event = {
      type: payload.type || "alert",
      channel,
      pattern,
      timestamp: payload.timestamp || Date.now(),
      ...payload
    };

    for (const socket of sockets) {
      if (socket.readyState !== 1) {
        continue;
      }
      await broadcastToRecipient(socket, event);
    }
  });
}

module.exports = {
  registerSocket,
  broadcastEvent,
  publishAlert,
  startPubSubBridge
};
