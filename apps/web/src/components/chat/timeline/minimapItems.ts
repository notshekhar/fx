/** What the minimap marks: each prompt you sent, and which of them are on screen. */
import type { MinimapPlace } from "./minimapGeometry";
import type { MessagesTimelineRow } from "./rowTypes";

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

/** Where the reader is. Runs on every scroll; rows the list hasn't placed yet are skipped. */
export function resolveMinimapPlace(
  items: ReadonlyArray<TimelineMinimapItem>,
  state: TimelinePositionState,
): MinimapPlace | null {
  const scrollTop = state.scroll ?? 0;
  const scrollBottom = scrollTop + (state.scrollLength ?? 0);
  let preceding: number | null = null;
  let first: number | null = null;
  let last = 0;
  for (const [index, item] of items.entries()) {
    const top = state.positionAtIndex?.(item.rowIndex);
    if (top === undefined || !Number.isFinite(top)) continue;
    // Rows run downwards: nothing after this one is on screen either.
    if (top >= scrollBottom) break;
    if (top + Math.max(1, state.sizeAtIndex?.(item.rowIndex) || 1) > scrollTop) {
      first ??= index;
      last = index;
    } else {
      preceding = index;
    }
  }
  if (first !== null) return { first, last };
  return preceding === null ? null : { first: preceding, last: preceding };
}
