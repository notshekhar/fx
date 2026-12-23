import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listenForScrollGestures, scrollTimelineFrom } from "./timelineGestures";

/** Just enough of an element for a wheel: a place in the tree, a scroll position, listeners that hear a bubbling event. */
class Box extends EventTarget {
  scrollTop = 0;
  scrollHeight = 100;
  clientHeight = 100;
  overflowY = "visible";
  constructor(readonly parentElement: Box | null = null) {
    super();
  }
  scrollBy({ top }: { top: number }) {
    this.scrollTop += top;
  }
  override dispatchEvent(event: Event): boolean {
    Object.defineProperty(event, "target", { value: this });
    this.hear(event);
    return !event.defaultPrevented;
  }
  hear(event: Event) {
    for (const listener of this.#wheels) listener(event);
    this.parentElement?.hear(event);
  }
  readonly #wheels = new Set<(event: Event) => void>();
  override addEventListener(type: string, listener: never) {
    if (type === "wheel") this.#wheels.add(listener);
  }
  override removeEventListener(_type: string, listener: never) {
    this.#wheels.delete(listener);
  }
}

class FakeWheel extends Event {
  static readonly DOM_DELTA_LINE = 1;
  static readonly DOM_DELTA_PAGE = 2;
  readonly deltaY: number;
  readonly deltaMode = 0;
  readonly ctrlKey: boolean;
  constructor(type: string, { deltaY = 0, ctrlKey = false }: WheelEventInit = {}) {
    super(type, { cancelable: true });
    this.deltaY = deltaY;
    this.ctrlKey = ctrlKey;
  }
}

const element = (box: Box) => box as unknown as HTMLElement;
const wheel = (box: Box, deltaY: number, ctrlKey = false) => box.dispatchEvent(new FakeWheel("wheel", { deltaY, ctrlKey }));

function scrollable(parent: Box | null, scrollTop: number): Box {
  return Object.assign(new Box(parent), { scrollHeight: 300, scrollTop, overflowY: "auto" });
}

/** The panel, the conversation in it, the input inside the conversation, and the footer beside it. */
function chat() {
  const panel = new Box();
  const timeline = scrollable(panel, 100);
  const input = new Box(timeline);
  const footer = new Box();
  const onScrollGesture = vi.fn();
  listenForScrollGestures(element(panel), { timeline: () => element(timeline), onScrollGesture });
  scrollTimelineFrom(element(footer), () => element(timeline));
  return { timeline, input, footer, onScrollGesture };
}

beforeEach(() => {
  vi.stubGlobal("WheelEvent", FakeWheel);
  vi.stubGlobal("getComputedStyle", (box: Box) => ({ overflowY: box.overflowY }));
});
afterEach(() => vi.unstubAllGlobals());

describe("scroll gestures over the conversation", () => {
  it("hears a wheel over the input", () => {
    const { input, onScrollGesture } = chat();
    wheel(input, 4);
    expect(onScrollGesture).toHaveBeenCalledTimes(1);
  });

  it("leaves a wheel to a long draft until the draft is at its end", () => {
    const { input, onScrollGesture } = chat();
    const draft = scrollable(input, 50);
    wheel(draft, 4);
    expect(onScrollGesture).not.toHaveBeenCalled();
    draft.scrollTop = 200;
    wheel(draft, 4);
    expect(onScrollGesture).toHaveBeenCalledTimes(1);
  });

  it("is not a pinch or a sideways wheel", () => {
    const { input, onScrollGesture } = chat();
    wheel(input, 4, true);
    wheel(input, 0);
    expect(onScrollGesture).not.toHaveBeenCalled();
  });
});

describe("a wheel over the footer bar", () => {
  it("scrolls the conversation, as the reader's own gesture", () => {
    const { timeline, footer, onScrollGesture } = chat();
    wheel(footer, -30);
    expect(timeline.scrollTop).toBe(70);
    expect(onScrollGesture).toHaveBeenCalledTimes(1);
  });

  it("scrolls the queued messages instead while they have more to show", () => {
    const { timeline, footer } = chat();
    wheel(scrollable(footer, 0), 30);
    expect(timeline.scrollTop).toBe(100);
  });
});
