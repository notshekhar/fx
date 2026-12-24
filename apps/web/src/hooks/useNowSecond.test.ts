import { afterEach, expect, spyOn, test } from "bun:test";

import { subscribeToSeconds } from "./useNowSecond";

const start = spyOn(globalThis, "setInterval");
const stop = spyOn(globalThis, "clearInterval");
afterEach(() => {
  start.mockRestore();
  stop.mockRestore();
});

test("every subscriber shares one timer, which stops with the last of them", async () => {
  let first = 0;
  let second = 0;
  const leaveFirst = subscribeToSeconds(() => (first += 1));
  const leaveSecond = subscribeToSeconds(() => (second += 1));
  expect(start).toHaveBeenCalledTimes(1);

  await new Promise((resolve) => setTimeout(resolve, 1100));
  expect([first, second]).toEqual([1, 1]);

  leaveFirst();
  expect(stop).not.toHaveBeenCalled();
  leaveSecond();
  expect(stop).toHaveBeenCalledTimes(1);
});
