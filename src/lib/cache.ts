type MemoryEntry = {
  value: string;
  expiresAt: number;
};

const memoryCache = new Map<string, MemoryEntry>();

const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

function hasUpstash() {
  return Boolean(UPSTASH_URL && UPSTASH_TOKEN);
}

async function upstashFetch(path: string[]) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return null;
  const res = await fetch(`${UPSTASH_URL}/${path.map(encodeURIComponent).join("/")}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash request failed: ${res.status}`);
  return (await res.json()) as { result?: unknown };
}

async function upstashSet(key: string, value: string, ttlSeconds: number) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return;
  const res = await fetch(`${UPSTASH_URL}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(["SET", key, value, "EX", ttlSeconds]),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash set failed: ${res.status}`);
}

export async function withCache<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
  if (hasUpstash()) {
    try {
      const data = await upstashFetch(["get", key]);
      const raw = data?.result;
      if (typeof raw === "string") {
        return JSON.parse(raw) as T;
      }
    } catch (error) {
      console.error("Redis cache get failed:", error);
    }
  } else {
    const entry = memoryCache.get(key);
    if (entry) {
      if (entry.expiresAt > Date.now()) {
        return JSON.parse(entry.value) as T;
      }
      memoryCache.delete(key);
    }
  }

  const value = await fn();
  const serialized = JSON.stringify(value);

  if (hasUpstash()) {
    try {
      await upstashSet(key, serialized, ttlSeconds);
    } catch (error) {
      console.error("Redis cache set failed:", error);
    }
  } else {
    memoryCache.set(key, { value: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  return value;
}
