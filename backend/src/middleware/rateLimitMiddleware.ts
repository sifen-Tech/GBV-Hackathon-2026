import type { NextFunction, Request, Response } from "express";

interface BucketEntry {
  timestamps: number[];
  lockedUntil: number;
}

const stores = new Map<string, Map<string, BucketEntry>>();

function getStore(namespace: string): Map<string, BucketEntry> {
  let store = stores.get(namespace);
  if (!store) {
    store = new Map<string, BucketEntry>();
    stores.set(namespace, store);
  }
  return store;
}

export interface RateLimitOptions {
  namespace: string;
  windowMs: number;
  maxAttempts: number;
  lockoutMs: number;
  getIdentifier?: (req: Request) => string | null;
  message?: string;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

function checkAndRecord(
  store: Map<string, BucketEntry>,
  key: string,
  now: number,
  windowMs: number,
  maxAttempts: number,
  lockoutMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const entry = store.get(key) ?? { timestamps: [], lockedUntil: 0 };

  if (entry.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
    };
  }

  const cutoff = now - windowMs;
  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  if (entry.timestamps.length >= maxAttempts) {
    entry.lockedUntil = now + lockoutMs;
    entry.timestamps = [];
    store.set(key, entry);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(lockoutMs / 1000)),
    };
  }

  entry.timestamps.push(now);
  store.set(key, entry);
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Per-IP and per-identifier sliding-window rate limiter with temporary lockout.
 */
export function createAuthRateLimiter(options: RateLimitOptions) {
  const store = getStore(options.namespace);

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const ipKey = `ip:${getClientIp(req)}`;
    const ipCheck = checkAndRecord(
      store,
      ipKey,
      now,
      options.windowMs,
      options.maxAttempts * 3,
      options.lockoutMs,
    );

    if (!ipCheck.allowed) {
      res.setHeader("Retry-After", String(ipCheck.retryAfterSeconds));
      res.status(429).json({
        message:
          options.message ||
          "Too many attempts. Please wait a few minutes before trying again.",
        retryAfterSeconds: ipCheck.retryAfterSeconds,
      });
      return;
    }

    const rawIdentifier = options.getIdentifier?.(req);
    const identifier =
      typeof rawIdentifier === "string"
        ? rawIdentifier.trim().toLowerCase()
        : "";

    if (identifier) {
      const idKey = `id:${identifier}`;
      const idCheck = checkAndRecord(
        store,
        idKey,
        now,
        options.windowMs,
        options.maxAttempts,
        options.lockoutMs,
      );

      if (!idCheck.allowed) {
        res.setHeader("Retry-After", String(idCheck.retryAfterSeconds));
        res.status(429).json({
          message:
            options.message ||
            "Too many attempts. Please wait a few minutes before trying again.",
          retryAfterSeconds: idCheck.retryAfterSeconds,
        });
        return;
      }
    }

    next();
  };
}

export function clearRateLimitIdentifier(namespace: string, identifier: string): void {
  const store = stores.get(namespace);
  if (!store || !identifier) return;
  store.delete(`id:${identifier.trim().toLowerCase()}`);
}
