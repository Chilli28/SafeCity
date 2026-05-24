const { appendPanicStream } = require("../valkey/streams");
const { publishAlert } = require("./pubsub");
const { assignResponders } = require("./responders");
const { hasActivePanicCooldown, setPanicCooldown } = require("./user-state");

async function triggerPanic({ userId, lat, lng, sessionToken }) {
  if (await hasActivePanicCooldown(userId)) {
    const error = new Error("cooldown active");
    error.statusCode = 429;
    throw error;
  }

  const assignment = await assignResponders({ userId, lat, lng });
  const timestamp = Date.now();

  await appendPanicStream({ userId, lat, lng, timestamp, sessionToken });
  await publishAlert("alerts:panic", {
    type: "panic.triggered",
    userId,
    lat: Number(lat),
    lng: Number(lng),
    responders: assignment.responders,
    timestamp
  });
  await setPanicCooldown(userId, sessionToken);

  return {
    userId,
    responders: assignment.responders,
    etaMinutes: assignment.etaMinutes,
    cooldownSeconds: 30,
    message: assignment.responders.length ? "Nearest responder is on the way" : "No responder found within 5 km"
  };
}

module.exports = {
  triggerPanic
};
