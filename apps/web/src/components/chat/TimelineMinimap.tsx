/**
 * The minimap down the conversation's right edge: one tick per prompt you
 * sent, a preview of it and its answer on hover, a click to jump there.
 *
 * Ported from t3code, including what keeps it usable in a long thread, where
 * hundreds of ticks share one rail: previous/next buttons that step from the
 * message you are reading, a wheel over the rail that scrolls the
 * conversation, ticks that animate only transform and opacity (every scroll
 * and streamed update flips a band of them), and preview text cleaned only
 * when it is shown.
 */
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useCallback, useMemo, useState, type MouseEvent } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  type MessagesTimelineRow,
  resolveTimelineMinimapCurrentIndex,
  resolveTimelineMinimapHeightStyle,
  resolveTimelineMinimapIndexFromPointer,
  resolveTimelineMinimapInteractiveWidth,
  resolveTimelineMinimapNavigationInteractive,
  resolveTimelineMinimapTopPercent,
  TIMELINE_MINIMAP_MIN_ITEMS,
} from "./MessagesTimeline.logic";
import { forwardWheelToTimeline } from "./timelineMinimapWheel";

export interface TimelineMinimapItem {
  readonly id: string;
  readonly rowIndex: number;
  /** As sent — cleaned up only when its preview opens. */
  readonly userText: string | null;
  readonly assistantText: string | null;
}

/** What the list reports about its layout, as much as the minimap reads. */
export interface TimelinePositionState {
  readonly scroll?: number;
  readonly scrollLength?: number;
  readonly positionAtIndex?: (index: number) => number | undefined;
  readonly sizeAtIndex?: (index: number) => number | undefined;
}

export function deriveTimelineMinimapItems(rows: ReadonlyArray<MessagesTimelineRow>): TimelineMinimapItem[] {
  const items: TimelineMinimapItem[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (row?.kind !== "message" || row.message.role !== "user") continue;
    items.push({
      id: row.id,
      rowIndex: index,
      userText: row.message.text,
      assistantText: finalAssistantTextOfTurn(rows, index),
    });
  }
  return items;
}

function finalAssistantTextOfTurn(rows: ReadonlyArray<MessagesTimelineRow>, userRowIndex: number) {
  let finalAssistantText: string | null = null;
  for (let index = userRowIndex + 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (row?.kind !== "message") continue;
    if (row.message.role === "user") break;
    if (row.message.role === "assistant") finalAssistantText = row.message.text ?? null;
  }
  return finalAssistantText;
}

function compactPreview(text: string | null | undefined) {
  const compact = text?.replace(/\s+/g, " ").trim() ?? "";
  return compact.length > 0 ? compact : null;
}

function previewOf(item: TimelineMinimapItem): TimelineMinimapItem {
  return { ...item, userText: compactPreview(item.userText), assistantText: compactPreview(item.assistantText) };
}

function finiteOrNull(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Brightens the ticks of the prompts on screen and answers which one the
 * reader is at. Runs on every scroll, so an unchanged tick is not touched —
 * rewriting even an equal attribute dirties style.
 */
export function markMinimapInView(
  items: ReadonlyArray<TimelineMinimapItem>,
  stripMap: ReadonlyMap<string, HTMLSpanElement>,
  state: TimelinePositionState,
): number | null {
  const scrollTop = state.scroll ?? 0;
  const scrollBottom = scrollTop + (state.scrollLength ?? 0);
  const itemBounds = items.map((item) => ({
    top: finiteOrNull(state.positionAtIndex?.(item.rowIndex)),
    height: finiteOrNull(state.sizeAtIndex?.(item.rowIndex)),
  }));
  for (const [index, item] of items.entries()) {
    const strip = stripMap.get(item.id);
    const { top, height } = itemBounds[index]!;
    const inView = top !== null && top < scrollBottom && top + Math.max(1, height ?? 1) > scrollTop;
    const next = inView ? "true" : "false";
    if (strip && strip.dataset.inView !== next) strip.dataset.inView = next;
  }
  return resolveTimelineMinimapCurrentIndex({ scrollTop, scrollBottom, itemBounds });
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

function NavigationButton(props: {
  readonly direction: "previous" | "next";
  readonly disabled: boolean;
  readonly interactive: boolean;
  readonly onClick: () => void;
}) {
  const previous = props.direction === "previous";
  const label = previous ? "Previous message" : "Next message";
  const Icon = previous ? ChevronUpIcon : ChevronDownIcon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              "absolute right-0 z-10 inline-flex translate-x-1/2 opacity-0 transition-opacity duration-150 group-hover/minimap:opacity-100 focus-within:opacity-100",
              props.interactive ? "pointer-events-auto" : "pointer-events-none",
              previous ? "bottom-[calc(100%+2px)]" : "top-[calc(100%+2px)]",
            )}
          />
        }
      >
        <Button
          aria-label={label}
          className="size-5 text-muted-foreground hover:text-foreground"
          disabled={props.disabled}
          onClick={props.onClick}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <Icon className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipPopup side={previous ? "top" : "bottom"}>{label}</TooltipPopup>
    </Tooltip>
  );
}

function Preview({ item, topPercent, translate }: { item: TimelineMinimapItem; topPercent: number; translate: string }) {
  return (
    <span
      className="pointer-events-auto absolute right-8 w-80 cursor-text select-text"
      data-minimap-preview
      onMouseMove={(event) => event.stopPropagation()}
      style={{ top: `${topPercent}%`, transform: `translateY(${translate})` }}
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

export function TimelineMinimap({
  bottomInset,
  hasPersistentGutter,
  hitStripWidth,
  currentIndex,
  items,
  stripMap,
  scrollNode,
  onSelect,
}: {
  bottomInset: number;
  hasPersistentGutter: boolean;
  hitStripWidth: number;
  /** The message the reader is at; previous/next step from it. */
  currentIndex: number | null;
  items: ReadonlyArray<TimelineMinimapItem>;
  stripMap: Map<string, HTMLSpanElement>;
  /** The conversation's scroller, which a wheel over the rail scrolls. */
  scrollNode: () => HTMLElement | null;
  onSelect: (item: TimelineMinimapItem) => void;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const resolvedActiveIndex = activeIndex !== null && activeIndex < items.length ? activeIndex : null;
  const activeSource = resolvedActiveIndex === null ? null : (items[resolvedActiveIndex] ?? null);
  const activeItem = useMemo(() => (activeSource ? previewOf(activeSource) : null), [activeSource]);
  const resolvedCurrentIndex = currentIndex !== null && currentIndex < items.length ? currentIndex : null;
  const previousItem = resolvedCurrentIndex === null ? null : (items[resolvedCurrentIndex - 1] ?? null);
  const nextItem = resolvedCurrentIndex === null ? null : (items[resolvedCurrentIndex + 1] ?? null);
  const navigationInteractive = resolveTimelineMinimapNavigationInteractive(hitStripWidth);

  const wheelTargetRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const onWheel = (event: WheelEvent) => {
        const timeline = scrollNode();
        if (timeline) forwardWheelToTimeline(event, timeline);
      };
      node.addEventListener("wheel", onWheel, { passive: false });
      return () => node.removeEventListener("wheel", onWheel);
    },
    [scrollNode],
  );

  const indexFromPointer = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      return resolveTimelineMinimapIndexFromPointer({
        itemCount: items.length,
        railTop: rect.top,
        railHeight: rect.height,
        pointerY: event.clientY,
      });
    },
    [items.length],
  );

  const moveActiveIndex = useCallback(
    (delta: number) => setActiveIndex((current) => Math.max(0, Math.min(items.length - 1, (current ?? 0) + delta))),
    [items.length],
  );

  if (items.length < TIMELINE_MINIMAP_MIN_ITEMS) return null;

  const activeTopPercent =
    resolvedActiveIndex === null ? 0 : resolveTimelineMinimapTopPercent(resolvedActiveIndex, items.length);
  const activeTranslate =
    resolvedActiveIndex === 0 ? "0%" : resolvedActiveIndex === items.length - 1 ? "-100%" : "-50%";

  return (
    <div
      className={cn(
        "group/minimap pointer-events-none absolute top-0 right-0 z-40 hidden w-18 [@media(pointer:fine)]:block",
        hasPersistentGutter
          ? "opacity-100"
          : "opacity-0 transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100",
      )}
      data-testid="timeline-minimap"
      data-persistent-gutter={hasPersistentGutter ? "true" : "false"}
      ref={wheelTargetRef}
      style={{ bottom: Math.max(0, Math.ceil(bottomInset)) }}
    >
      <div className="relative h-full w-full select-none">
        <div
          className={cn(
            "absolute top-1/2 right-3 -translate-y-1/2",
            // Capped to the right-hand gutter so it never overlays the reading
            // column; with no usable gutter it goes inert.
            hitStripWidth > 0 ? "pointer-events-auto" : "pointer-events-none",
          )}
          style={{
            height: resolveTimelineMinimapHeightStyle(items.length),
            width: resolveTimelineMinimapInteractiveWidth(hitStripWidth, activeItem !== null),
          }}
        >
          <NavigationButton
            direction="previous"
            disabled={previousItem === null}
            interactive={navigationInteractive}
            onClick={() => previousItem && onSelect(previousItem)}
          />
          <button
            aria-label={`Jump to message: ${activeItem?.userText ?? "User message"}`}
            className="absolute inset-y-0 right-0 w-full cursor-pointer bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
            onBlur={() => setActiveIndex(null)}
            onClick={(event) => {
              if (targetsPreview(event.target)) return;
              const index = indexFromPointer(event);
              const item = index === null ? null : (items[index] ?? null);
              if (item) onSelect(item);
              event.currentTarget.blur();
            }}
            onFocus={() => setActiveIndex((current) => current ?? resolvedCurrentIndex ?? 0)}
            onKeyDown={(event) => {
              const step: Record<string, () => void> = {
                ArrowDown: () => moveActiveIndex(1),
                ArrowUp: () => moveActiveIndex(-1),
                Home: () => setActiveIndex(0),
                End: () => setActiveIndex(items.length - 1),
                Enter: () => activeSource && onSelect(activeSource),
                " ": () => activeSource && onSelect(activeSource),
              };
              const run = step[event.key];
              if (!run) return;
              event.preventDefault();
              run();
            }}
            onMouseDown={(event) => {
              if (!targetsPreview(event.target)) event.preventDefault();
            }}
            onMouseLeave={() => setActiveIndex(null)}
            onMouseMove={(event) => setActiveIndex(indexFromPointer(event))}
            type="button"
          >
            <div className="absolute top-0 right-0 h-full w-px bg-border/15" />
            {items.map((item, index) => {
              const activeDistance = resolvedActiveIndex === null ? null : Math.abs(index - resolvedActiveIndex);
              return (
                // Only transform and opacity animate: in-view state and the
                // hover fisheye change on every scroll and streamed update,
                // and width or colour transitions would repaint each tick.
                <span
                  aria-hidden="true"
                  className={cn(
                    "group/strip pointer-events-none absolute right-0 h-0.5 w-6 origin-right -translate-y-1/2 rounded-full transition-transform duration-150",
                    activeDistance === 0 ? "bg-muted-foreground/75" : "bg-muted-foreground/35",
                    tickScale(activeDistance),
                  )}
                  data-in-view="false"
                  data-minimap-strip
                  key={item.id}
                  ref={(node) => {
                    if (node) stripMap.set(item.id, node);
                    else stripMap.delete(item.id);
                  }}
                  style={{ top: `${resolveTimelineMinimapTopPercent(index, items.length)}%` }}
                >
                  <span className="absolute inset-0 rounded-full bg-foreground/90 opacity-0 transition-opacity duration-150 group-data-[in-view=true]/strip:opacity-100" />
                </span>
              );
            })}
            {activeItem ? <Preview item={activeItem} topPercent={activeTopPercent} translate={activeTranslate} /> : null}
          </button>
          <NavigationButton
            direction="next"
            disabled={nextItem === null}
            interactive={navigationInteractive}
            onClick={() => nextItem && onSelect(nextItem)}
          />
        </div>
      </div>
    </div>
  );
}
