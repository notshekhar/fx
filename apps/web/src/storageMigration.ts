// Compatibility identifiers live here so rebranding does not discard saved data.
export const LEGACY_STORAGE_PREFIX = "t3code";

// IndexedDB names are persistent identities. Keep existing connections.
export const CONNECTION_DATABASE_NAME = `${LEGACY_STORAGE_PREFIX}:connection-runtime`;

/** What the app's keys were called under its earlier names, and what they are now. */
const RENAMED_PREFIXES: readonly (readonly [from: string, to: string])[] = [
  [LEGACY_STORAGE_PREFIX, "loop"],
  ["fx", "oren"],
];

function renamedKey(key: string): string | null {
  for (const [from, to] of RENAMED_PREFIXES) {
    if ([":", ".", "-"].some((separator) => key.startsWith(from + separator))) return to + key.slice(from.length);
  }
  return null;
}

export function migrateLocalStorage(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) {
    const target = key && renamedKey(key);
    if (!key || !target) continue;
    try {
      const value = storage.getItem(key);
      if (value !== null && storage.getItem(target) === null) {
        storage.setItem(target, value);
      }
      storage.removeItem(key);
    } catch {
      // Leave the original intact and retry on the next launch (e.g. quota errors).
    }
  }
}

if (typeof window !== "undefined") {
  try {
    migrateLocalStorage(window.localStorage);
  } catch {
    // Storage may be unavailable; the app can still start with its defaults.
  }
}
