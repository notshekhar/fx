/**
 * Whether a failed turn hit the account's usage limit, and when it resets —
 * t3code classifies these apart from other failures, so the thread offers
 * Resume / Resume at reset / Snooze until reset instead of a bare error.
 *
 * Read from what each adapter actually sends (checked 2026-12-20):
 * - Claude's adapter fails the prompt with ACP's `-32003` (Quota exceeded),
 *   its data carrying `resetsAt` (RFC 3339) and Claude Code's `rateLimit`
 *   (`resetsAt` in epoch seconds).
 * - Codex fails with its own wording, "You've hit your usage limit…", and
 *   sometimes "try again at 3:05 PM" / "try again in 2 hours".
 * When the error names no time, the agent's last `quota/status` does: the
 * latest reset of a meter it reports exceeded.
 */
import type { QuotaPool } from "@agentclientprotocol/sdk/unstable";

import type { UsageLimitStop } from "../store/index.js";

/** ACP's Quota exceeded error code. */
const QUOTA_EXCEEDED = -32003;

const LIMIT_WORDS = /usage limit|rate limit(?:ed)?|quota exceeded|limit reached|out of credits|hit your (?:\w+ )?limit/i;

interface ErrorShape {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly data?: { readonly resetsAt?: unknown; readonly rateLimit?: { readonly resetsAt?: unknown } };
}

/** The usage limit a failed turn hit, or null when it failed for another reason. */
export function usageLimitOf(error: unknown, quota: readonly QuotaPool[] = [], now = Date.now()): UsageLimitStop | null {
  const shape = (typeof error === "object" && error !== null ? error : {}) as ErrorShape;
  const message = typeof shape.message === "string" ? shape.message : typeof error === "string" ? error : "";
  if (shape.code !== QUOTA_EXCEEDED && !LIMIT_WORDS.test(message)) return null;
  const resetAt = resetFromData(shape.data) ?? resetFromText(message, now) ?? resetFromQuota(quota, now);
  return { resetAt, message: message || "Usage limit reached" };
}

function resetFromData(data: ErrorShape["data"]): number | null {
  const iso = typeof data?.resetsAt === "string" ? Date.parse(data.resetsAt) : NaN;
  if (Number.isFinite(iso)) return iso;
  const seconds = data?.rateLimit?.resetsAt;
  return typeof seconds === "number" && seconds > 0 ? seconds * 1000 : null;
}

const UNIT_MS: Record<string, number> = { second: 1_000, minute: 60_000, hour: 3_600_000, day: 86_400_000 };

/** "…|1734567890" (Claude Code's old limit text), "try again in 2 hours", "try again at 3:05 PM". */
function resetFromText(message: string, now: number): number | null {
  const epoch = /\|(\d{10})\b/.exec(message);
  if (epoch) return Number(epoch[1]) * 1000;
  const after = /\bin (\d+) (second|minute|hour|day)s?\b/i.exec(message);
  if (after) return now + Number(after[1]) * UNIT_MS[after[2]!.toLowerCase()]!;
  const at = /\bat (\d{1,2}):(\d{2})\s*([ap]\.?m\.?)?/i.exec(message);
  return at ? nextClockTime(Number(at[1]), Number(at[2]), at[3], now) : null;
}

/** The next time the local clock reads hour:minute — today, or tomorrow when that has passed. */
function nextClockTime(hour: number, minute: number, meridiem: string | undefined, now: number): number | null {
  const pm = meridiem?.toLowerCase().startsWith("p") === true;
  const h = meridiem ? (hour % 12) + (pm ? 12 : 0) : hour;
  if (h > 23 || minute > 59) return null;
  const at = new Date(now);
  at.setHours(h, minute, 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}

/** A retry fails until every exceeded meter resets, so the latest of their resets. */
function resetFromQuota(pools: readonly QuotaPool[], now: number): number | null {
  let latest: number | null = null;
  for (const meter of pools.flatMap((pool) => pool.meters ?? [])) {
    if (meter.status !== "exceeded" || !meter.resetsAt) continue;
    const at = Date.parse(meter.resetsAt);
    if (Number.isFinite(at) && at > now && (latest === null || at > latest)) latest = at;
  }
  return latest;
}
