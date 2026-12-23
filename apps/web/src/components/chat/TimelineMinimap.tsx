/**
 * The minimap down the conversation's right edge: one tick per prompt you
 * sent, a preview of it and its answer on hover, a click to jump there.
 *
 * Its ticks keep their distance however long the thread is. It shows up to a
 * hundred and scrolls past that, together with the conversation
 * (`useMinimapRail`); a faded end says there is more that way.
 *
 * Ported from t3code, including what keeps it cheap in a long thread: ticks
 * animate only transform and opacity, only those on the rail are drawn, and
 * preview text is cleaned only when it is shown.
 */
import { type CSSProperties, type KeyboardEvent, type MouseEvent, useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import {
  clamp,
  type MinimapPlace,
  resolveMinimapIndexFromPointer,
  resolveMinimapRailHeight,
  resolveMinimapTickTop,
  resolveTimelineMinimapInteractiveWidth,
  TIMELINE_MINIMAP_ITEM_SPACING,
  TIMELINE_MINIMAP_MIN_ITEMS,
} from "./timeline/minimapGeometry";
import type { TimelineMinimapItem } from "./timeline/minimapItems";
import { useMinimapRail } from "./timeline/useMinimapRail";
import type { MinimapGutter } from "./timeline/useTimelineMinimap";

/** How much of the rail fades at an end with more ticks past it. */
const RAIL_FADE_PX = 32;

function compactPreview(text: string | null | undefined) {
  const compact = text?.replace(/\s+/g, " ").trim() ?? "";
  return compact.length > 0 ? compact : null;
}

function previewOf(item: TimelineMinimapItem): TimelineMinimapItem {
  return { ...item, userText: compactPreview(item.userText), assistantText: compactPreview(item.assistantText) };
}

function targetsPreview(target: EventTarget): boolean {
  return target instanceof Element && target.closest("[data-minimap-preview]") !== null;
}

/** A tick's length by its distance from the hovered one, as a scale of the fixed 24px box. */
function tickScale(activeDistance: number | null): string {
  if (activeDistance === 0) return "scale-x-100";
  if (activeDistance === 1) return "scale-x-[0.667]";
  if (activeDistance === 2) return "scale-x-[0.417]";
  return "scale-x-[0.333]";
}

function railFade(scrollTop: number, maxScroll: number): CSSProperties {
  if (maxScroll === 0) return {};
  // Grows with what is hidden, so an end reached is an end drawn whole.
  const top = Math.min(RAIL_FADE_PX, scrollTop);
  const bottom = Math.min(RAIL_FADE_PX, maxScroll - scrollTop);
  return {
    maskImage: `linear-gradient(to bottom, transparent, black ${top}px, black calc(100% - ${bottom}px), transparent)`,
  };
}

function Preview({ item, top, translate }: { item: TimelineMinimapItem; top: number; translate: string }) {
  return (
    <span
      className="pointer-events-auto absolute right-8 w-80 cursor-text select-text"
      data-minimap-preview
      onMouseMove={(event) => event.stopPropagation()}
      style={{ top, transform: `translateY(${translate})` }}
    >
      <span className="dropdown-glass block rounded-xl p-3 text-left text-popover-foreground shadow-xl shadow-black/25">
        <span className="block max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-sm font-medium leading-5">
          {item.userText ?? "User message"}
        </span>
        {item.assistantText ? (
          <span
            className="mt-1 max-h-[3.75rem] overflow-hidden text-muted-foreground text-sm leading-5"
            style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3 }}
          >
            {item.assistantText}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** The ticks on the rail now, and no others. */
function Ticks({
  items,
  place,
  activeIndex,
  railHeight,
  scrollTop,
  maxScroll,
}: {
  items: ReadonlyArray<TimelineMinimapItem>;
  place: MinimapPlace | null;
  activeIndex: number | null;
  railHeight: number;
  scrollTop: number;
  maxScroll: number;
}) {
  const start = Math.floor(scrollTop / TIMELINE_MINIMAP_ITEM_SPACING);
  const end = Math.ceil((scrollTop + railHeight) / TIMELINE_MINIMAP_ITEM_SPACING);
  return (
    <span aria-hidden="true" className="absolute inset-0 overflow-hidden" style={railFade(scrollTop, maxScroll)}>
      <span className="absolute top-0 right-0 h-full w-px bg-border/15" />
      {items.slice(start, end).map((item, offset) => {
        const index = start + offset;
        const activeDistance = activeIndex === null ? null : Math.abs(index - activeIndex);
        const inView = place !== null && index >= place.first && index <= place.last;
        return (
          // Only transform and opacity animate: the hover fisheye and the
          // place change often, and width or colour would repaint each tick.
          <span
            className={cn(
              "pointer-events-none absolute right-0 h-0.5 w-6 origin-right -translate-y-1/2 rounded-full transition-transform duration-150",
              activeDistance === 0 ? "bg-muted-foreground/75" : "bg-muted-foreground/35",
              tickScale(activeDistance),
            )}
            data-in-view={inView}
            data-minimap-strip
            key={item.id}
            style={{ top: resolveMinimapTickTop(index, scrollTop) }}
          >
            <span
              className={cn(
                "absolute inset-0 rounded-full bg-foreground/90 transition-opacity duration-150",
                inView ? "opacity-100" : "opacity-0",
              )}
            />
          </span>
        );
      })}
    </span>
  );
}

interface TimelineMinimapProps {
  bottomInset: number;
  gutter: MinimapGutter;
  place: MinimapPlace | null;
  items: ReadonlyArray<TimelineMinimapItem>;
  /** The conversation's scroller. */
  scrollNode: () => HTMLElement | null;
  onSelect: (item: TimelineMinimapItem, animated: boolean) => void;
}

/** The tick under the pointer or picked with the keyboard, and going to its prompt. */
function useActiveTick({
  items,
  place,
  rail,
  railHeight,
  onSelect,
}: Pick<TimelineMinimapProps, "items" | "place" | "onSelect"> & {
  rail: ReturnType<typeof useMinimapRail>;
  railHeight: number;
}) {
  const [pickedIndex, setIndex] = useState<number | null>(null);
  const index = pickedIndex !== null && pickedIndex < items.length ? pickedIndex : null;
  const lastIndex = items.length - 1;

  const goTo = (target: number | null) => {
    const item = target === null ? undefined : items[target];
    if (item) onSelect(item, true);
  };
  const pick = (target: number) => {
    const next = clamp(target, 0, lastIndex);
    setIndex(next);
    rail.reveal({ first: next, last: next });
  };
  const indexAt = (event: MouseEvent<HTMLElement>) =>
    resolveMinimapIndexFromPointer({
      itemCount: items.length,
      railHeight,
      scrollTop: rail.scrollTop,
      rail: event.currentTarget.getBoundingClientRect(),
      pointerY: event.clientY,
    });
  const clear = () => setIndex(null);

  const from = index ?? 0;
  const keys: Readonly<Record<string, () => void>> = {
    ArrowDown: () => pick(from + 1),
    ArrowUp: () => pick(from - 1),
    Home: () => pick(0),
    End: () => pick(lastIndex),
    Enter: () => goTo(index),
    " ": () => goTo(index),
  };

  return {
    index,
    handlers: {
      onBlur: clear,
      onMouseLeave: clear,
      // The rail moves under a pointer that holds still.
      onWheel: clear,
      onMouseMove: (event: MouseEvent<HTMLElement>) => setIndex(indexAt(event)),
      onFocus: () => setIndex((current) => current ?? place?.first ?? 0),
      onMouseDown: (event: MouseEvent<HTMLElement>) => {
        if (!targetsPreview(event.target)) event.preventDefault();
      },
      onClick: (event: MouseEvent<HTMLElement>) => {
        if (targetsPreview(event.target)) return;
        goTo(indexAt(event));
        event.currentTarget.blur();
      },
      onKeyDown: (event: KeyboardEvent) => {
        const run = keys[event.key];
        if (!run) return;
        event.preventDefault();
        run();
      },
    },
  };
}

export function TimelineMinimap({ bottomInset, gutter, place, items, scrollNode, onSelect }: TimelineMinimapProps) {
  const { hasPersistentGutter, hitStripWidth, canvasHeight } = gutter;
  const inset = Math.max(0, Math.ceil(bottomInset));
  const railHeight = resolveMinimapRailHeight(items.length, canvasHeight - inset);
  const rail = useMinimapRail({
    itemCount: items.length,
    railHeight,
    place,
    scrollNode,
    onStepTo: (index) => {
      const item = items[index];
      if (item) onSelect(item, false);
    },
  });
  const { index: activeIndex, handlers } = useActiveTick({ items, place, rail, railHeight, onSelect });
  const activeSource = activeIndex === null ? null : (items[activeIndex] ?? null);
  const activeItem = useMemo(() => (activeSource ? previewOf(activeSource) : null), [activeSource]);

  if (items.length < TIMELINE_MINIMAP_MIN_ITEMS || railHeight === 0) return null;

  return (
    <div
      className={cn(
        "pointer-events-none absolute top-0 right-0 z-40 hidden w-18 [@media(pointer:fine)]:block",
        hasPersistentGutter
          ? "opacity-100"
          : "opacity-0 transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100",
      )}
      data-testid="timeline-minimap"
      data-persistent-gutter={hasPersistentGutter ? "true" : "false"}
      ref={rail.wheelTargetRef}
      style={{ bottom: inset }}
    >
      <button
        {...handlers}
        aria-label={`Jump to message: ${activeItem?.userText ?? "User message"}`}
        className={cn(
          "absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer select-none bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
          // Capped to the right-hand gutter so it never overlays the reading
          // column; with no usable gutter it goes inert.
          hitStripWidth > 0 ? "pointer-events-auto" : "pointer-events-none",
        )}
        style={{
          height: railHeight,
          width: resolveTimelineMinimapInteractiveWidth(hitStripWidth, activeItem !== null),
        }}
        type="button"
      >
        <Ticks
          activeIndex={activeIndex}
          items={items}
          maxScroll={rail.maxScroll}
          place={place}
          railHeight={railHeight}
          scrollTop={rail.scrollTop}
        />
        {activeItem && activeIndex !== null ? (
          <Preview
            item={activeItem}
            top={resolveMinimapTickTop(activeIndex, rail.scrollTop)}
            translate={activeIndex === 0 ? "0%" : activeIndex === items.length - 1 ? "-100%" : "-50%"}
          />
        ) : null}
      </button>
    </div>
  );
}
