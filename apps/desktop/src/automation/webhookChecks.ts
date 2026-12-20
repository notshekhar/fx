/**
 * What a webhook request must pass before it runs a task: its HMAC-SHA256
 * signature and the task's filters. Both copied from t3code
 * (`webhookVerification.ts`, `webhookFilter.ts`).
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import type { WebhookFilter, WebhookSignature } from "./schedule.js";
import { expressionResolver, hasWildcard, type WebhookRequest } from "./webhookTemplate.js";

/**
 * Checks the signature header against HMAC-SHA256 of the exact body bytes
 * under the task's secret. The header may start with `prefix` (any case);
 * the rest is the digest in hex or base64. Compared in constant time.
 */
export function verifySignature(input: {
  readonly signature: WebhookSignature;
  readonly secret: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Uint8Array;
}): boolean {
  const received = input.headers[input.signature.header.toLowerCase()];
  if (typeof received !== "string") return false;
  const value = received.trim();
  const { prefix } = input.signature;
  if (prefix !== "" && !value.toLowerCase().startsWith(prefix.toLowerCase())) return false;
  const tag = decodeDigest(value.slice(prefix.length), input.signature.encoding);
  if (!tag) return false;
  const expected = createHmac("sha256", input.secret).update(input.body).digest();
  return tag.length === expected.length && timingSafeEqual(tag, expected);
}

/** Compares two secrets through their hashes, so neither's length leaks. */
export function sameSecret(a: string, b: string): boolean {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

function decodeDigest(text: string, encoding: WebhookSignature["encoding"]): Buffer | null {
  if (encoding === "hex") return /^[0-9a-f]+$/i.test(text) && text.length % 2 === 0 ? Buffer.from(text, "hex") : null;
  return /^[A-Za-z0-9+/_-]+={0,2}$/.test(text) ? Buffer.from(text, "base64") : null;
}

function scalarText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function matchesScalar(filter: WebhookFilter, text: string): boolean {
  switch (filter.op) {
    case "equals":
      return text === filter.value;
    case "notEquals":
      return text !== filter.value;
    case "in":
      return filter.value.includes(text);
    case "startsWith":
      return text.startsWith(filter.value);
    case "exists":
      return true;
  }
}

/**
 * Null counts as missing. A `[]` path resolves to a list: `equals`, `in` and
 * `startsWith` match when any element does, `notEquals` only when none
 * equals the value, `exists` when the list has an element.
 */
function matchesFilter(filter: WebhookFilter, value: unknown): boolean {
  if (Array.isArray(value) && hasWildcard(filter.path)) {
    if (filter.op === "exists") return value.some((element) => element !== null && element !== undefined);
    const texts = value.map(scalarText).filter((text): text is string => text !== undefined);
    if (filter.op === "notEquals") return texts.every((text) => text !== filter.value);
    return texts.some((text) => matchesScalar(filter, text));
  }
  if (filter.op === "exists") return value !== undefined && value !== null;
  const text = scalarText(value);
  return text !== undefined && matchesScalar(filter, text);
}

/** t3code's wording for the first filter a request fails, numbered from 1; null when all match. */
export function failedFilter(filters: readonly WebhookFilter[], request: WebhookRequest): string | null {
  const resolve = expressionResolver(request);
  for (const [index, filter] of filters.entries()) {
    if (!matchesFilter(filter, resolve(filter.path))) return `Filter ${index + 1} (${filter.path}) did not match.`;
  }
  return null;
}
