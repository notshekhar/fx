import { beforeEach, describe, expect, mock, test } from "bun:test";

/** What Electron's app was asked to do, in order. */
const calls: string[] = [];
const listeners = new Map<string, () => void>();

void mock.module("electron", () => ({
  app: {
    on: (event: string, listener: () => void) => listeners.set(event, listener),
    setBadgeCount: (count: number) => calls.push(`badge ${count}`),
    dock: { bounce: (type: string) => calls.push(`bounce ${type}`) },
  },
}));

const { Attention } = await import("./attention");

function attention(focused: { value: boolean }) {
  return new Attention({ isFocused: () => focused.value, window: () => null });
}

describe.skipIf(process.platform !== "darwin")("getting attention from the background", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  test("a question bounces until oren is opened; a finished turn bounces once", () => {
    const alerts = attention({ value: false });
    alerts.ask("a", "question");
    alerts.ask("b", "finished");
    expect(calls).toEqual(["badge 1", "bounce critical", "badge 2", "bounce informational"]);
  });

  test("the badge counts threads, not events", () => {
    const alerts = attention({ value: false });
    alerts.ask("a", "question");
    alerts.ask("a", "finished");
    expect(calls.filter((call) => call.startsWith("badge"))).toEqual(["badge 1", "badge 1"]);
  });

  test("nothing happens while oren is in front", () => {
    attention({ value: true }).ask("a", "question");
    expect(calls).toEqual([]);
  });

  test("opening oren clears the badge", () => {
    attention({ value: false }).ask("a", "question");
    listeners.get("browser-window-focus")?.();
    expect(calls.at(-1)).toBe("badge 0");
  });
});
