import { expect, it } from "vitest";

import { frameOfEvent, matching } from "./live";

it("an event reads as a message received, named only when it has a name", () => {
  const event = { index: 1, offsetMs: 5, event: "message", data: "é", id: "7" };
  expect(frameOfEvent(event)).toMatchObject({ direction: "received", text: "é", size: 2, event: null, id: "7" });
  expect(frameOfEvent({ ...event, event: "tick" }).event).toBe("tick");
});

it("filters by the text or the event's name, in any case", () => {
  const frames = [["tick", "one"], ["done", "TWO"]].map(([event, data], index) => frameOfEvent({ index, offsetMs: 0, event: event!, data: data!, id: null }));
  expect(matching(frames, "two ").map(({ index }) => index)).toEqual([1]);
  expect(matching(frames, "TICK").map(({ index }) => index)).toEqual([0]);
  expect(matching(frames, "")).toBe(frames);
});
