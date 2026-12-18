import { describe, expect, it } from "vite-plus/test";

import {
  onTerminalFocusRequest,
  requestTerminalFocus,
  takeTerminalFocusRequest,
  terminalFocusKey,
} from "./focusRequests";

describe("terminal focus requests", () => {
  it("hands a request to the terminal once, then forgets it", () => {
    const key = terminalFocusKey("env:thread-1", "term-1");
    requestTerminalFocus(key);

    expect(takeTerminalFocusRequest(key)).toBe(true);
    expect(takeTerminalFocusRequest(key)).toBe(false);
  });

  it("keeps requests for different terminals apart", () => {
    const first = terminalFocusKey("env:thread-1", "term-1");
    const second = terminalFocusKey("env:thread-1", "term-2");
    requestTerminalFocus(second);

    expect(takeTerminalFocusRequest(first)).toBe(false);
    expect(takeTerminalFocusRequest(second)).toBe(true);
  });

  it("tells a mounted terminal about a request as it is made", () => {
    const heard: string[] = [];
    const unsubscribe = onTerminalFocusRequest((key) => heard.push(key));
    requestTerminalFocus("env:thread-1:term-3");
    unsubscribe();
    requestTerminalFocus("env:thread-1:term-4");

    expect(heard).toEqual(["env:thread-1:term-3"]);
    takeTerminalFocusRequest("env:thread-1:term-3");
    takeTerminalFocusRequest("env:thread-1:term-4");
  });
});
