const http = require("http");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { WebSocketServer } = require("ws");

const incidentsRoutes = require("./routes/incidents");
const panicRoutes = require("./routes/panic");
const respondersRoutes = require("./routes/responders");
const statsRoutes = require("./routes/stats");
const { getClient, ensureReady, isValkeyAvailable, probeValkey } = require("./valkey/client");
const { startPubSubBridge, registerSocket, broadcastEvent } = require("./services/pubsub");
const { startIncidentWorker, ensureIncidentStreamGroup } = require("./valkey/streams");
const { ensureIncidentSearchIndex } = require("./valkey/search");
const { ensureBloomFilter } = require("./valkey/bloom");
const { getStatsSnapshot } = require("./services/stats");
const { seedDemoIncidents } = require("./services/demo");
const { addActivePresence, removeActivePresence } = require("./services/presence");

dotenv.config();

const app = express();
const server = http.createServer(app);
const wsServer = new WebSocketServer({ server, path: "/ws" });
const port = Number(process.env.PORT || 3000);

// Allow local Vite ports to vary during development.
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }

      const allowedHostPattern = /^https?:\/\/(localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(:\d+)?$/;
      if (process.env.FRONTEND_URL && origin === process.env.FRONTEND_URL) {
        return callback(null, true);
      }
      if (allowedHostPattern.test(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed by CORS"), false);
    },
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));

app.get("/health", async (req, res) => {
  try {
    if (!isValkeyAvailable()) {
      return res.status(503).json({ status: "degraded", valkey: "fallback", error: "Valkey unavailable; local runtime store active" });
    }

    const client = getClient();
    await Promise.race([
      ensureReady(client),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Valkey health check timed out")), 3000))
    ]);
    const pong = await Promise.race([
      client.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Valkey ping timed out")), 3000))
    ]);
    res.json({ status: "ok", valkey: pong === "PONG" || pong === "OK" ? "up" : "unknown" });
  } catch (error) {
    res.status(503).json({ status: "degraded", valkey: "down", error: error.message });
  }
});

app.use("/api", incidentsRoutes);
app.use("/api", panicRoutes);
app.use("/api", respondersRoutes);
app.use("/api", statsRoutes);

app.post("/api/demo/seed", async (req, res) => {
  try {
    const seeded = await seedDemoIncidents({ sessionToken: req.header("x-session-token") || "demo" });
    res.json({ ok: true, incidents: seeded });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get("/api/events", async (req, res) => {
  try {
    const stats = await getStatsSnapshot();
    res.json({ events: stats.recentEvents });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.use((error, req, res, next) => {
  res.status(500).json({ error: error.message || "Unexpected server error" });
});

wsServer.on("connection", (socket, request) => {
  const url = new URL(request.url, "http://localhost");
  const sessionToken = url.searchParams.get("sessionToken") || "anonymous";
  socket.sessionToken = sessionToken;
  registerSocket(socket, sessionToken);
  void addActivePresence(sessionToken);
  socket.send(JSON.stringify({ type: "connection.ready", sessionToken }));

  socket.on("message", (payload) => {
    try {
      const message = JSON.parse(payload.toString());
      if (message.type === "ping") {
        socket.send(JSON.stringify({ type: "pong", timestamp: Date.now() }));
      }
    } catch (error) {
      socket.send(JSON.stringify({ type: "error", message: "Invalid WebSocket payload" }));
    }
  });

  socket.on("close", () => {
    void removeActivePresence(sessionToken);
    broadcastEvent({ type: "socket.disconnected", sessionToken });
  });
});

async function bootstrap() {
  startPubSubBridge();
  server.listen(port, () => {
    console.log(`SafeCity backend listening on port ${port}`);
  });

  void probeValkey().then((available) => {
    console.log(`SafeCity data mode: ${available ? "valkey" : "local-fallback"}`);
  });

  void Promise.all([ensureReady(getClient()), ensureIncidentSearchIndex(), ensureIncidentStreamGroup(), ensureBloomFilter()]).catch(
    (error) => {
      console.error("Bootstrap warning:", error.message);
    }
  );

  void startIncidentWorker().catch((error) => {
    console.error("Incident worker startup warning:", error.message);
  });
}

bootstrap().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
