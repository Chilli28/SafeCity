const crypto = require("crypto");

const { getClient, isValkeyAvailable } = require("../valkey/client");

const memoryBuckets = new Map();

function getIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req.ip || req.socket?.remoteAddress || "unknown";
}

function cleanupMemoryBucket(bucket, windowStart) {
  while (bucket.length && bucket[0] < windowStart) {
    bucket.shift();
  }
}

async function checkValkeyBucket(key, windowMs, maxRequests) {
  const now = Date.now();
  const windowStart = now - windowMs;
  const member = `${now}:${crypto.randomUUID().slice(0, 8)}`;
  const client = getClient();

  const pipeline = client.pipeline();
  pipeline.zremrangebyscore(key, 0, windowStart - 1);
  pipeline.zadd(key, now, member);
  pipeline.zcard(key);
  pipeline.expire(key, Math.ceil(windowMs / 1000) * 2);

  const results = await pipeline.exec();
  const currentCount = Number(results?.[2]?.[1] ?? results?.[2]?.[0] ?? 0);
  const allowed = currentCount <= maxRequests;

  if (!allowed) {
    await client.zrem(key, member);
  }

  return {
    allowed,
    remaining: Math.max(maxRequests - (allowed ? currentCount : currentCount - 1), 0),
    retryAfterSeconds: Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000))
  };
}

function checkMemoryBucket(key, windowMs, maxRequests) {
  const now = Date.now();
  const windowStart = now - windowMs;
  const bucket = memoryBuckets.get(key) || [];
  cleanupMemoryBucket(bucket, windowStart);
  bucket.push(now);
  memoryBuckets.set(key, bucket);

  const allowed = bucket.length <= maxRequests;
  if (!allowed) {
    bucket.pop();
  }

  return {
    allowed,
    remaining: Math.max(maxRequests - bucket.length, 0),
    retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000))
  };
}

function createRateLimiter({ keyPrefix, windowMs, maxRequests, message }) {
  return async function rateLimiter(req, res, next) {
    const ip = getIp(req);
    const key = `${keyPrefix}:${ip}`;

    try {
      const result = isValkeyAvailable()
        ? await checkValkeyBucket(key, windowMs, maxRequests)
        : checkMemoryBucket(key, windowMs, maxRequests);

      if (!result.allowed) {
        res.setHeader("Retry-After", String(result.retryAfterSeconds));
        return res.status(429).json({ error: message || "Too many requests" });
      }

      res.setHeader("X-RateLimit-Limit", String(maxRequests));
      res.setHeader("X-RateLimit-Remaining", String(result.remaining));
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = {
  createRateLimiter
};