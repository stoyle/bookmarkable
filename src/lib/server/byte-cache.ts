import { setTimeout } from "node:timers";

// Retain the most recently used entries within both a payload budget and a
// count limit. Reading an entry never extends the publisher's deadline.
export function byteCache<T>(
  { capacity, maximumEntries }: { capacity: number; maximumEntries: number },
  now = Date.now,
) {
  const entries = new Map<
    string,
    {
      value: T;
      bytes: number;
      expires: number;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  let used = 0;

  function remove(key: string) {
    const entry = entries.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    used -= entry.bytes;
    entries.delete(key);
  }

  function get(key: string) {
    const entry = entries.get(key);
    if (!entry) return;
    if (entry.expires <= now()) {
      remove(key);
      return;
    }
    entries.delete(key);
    entries.set(key, entry);
    return entry.value;
  }

  function set(key: string, value: T, size: number, expires: number) {
    remove(key);
    const ttl = expires - now();
    const bytes = size + 2 * key.length;
    if (ttl <= 0 || bytes > capacity || maximumEntries <= 0) return;
    for (const oldest of entries.keys()) {
      if (entries.size < maximumEntries && used + bytes <= capacity) break;
      remove(oldest);
    }
    const timer = setTimeout(() => remove(key), ttl);
    timer.unref();
    entries.set(key, { value, bytes, expires, timer });
    used += bytes;
  }

  return { get, set, remove };
}
