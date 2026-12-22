/** What the timeline draws, worked out without React; each concern has its own file in `timeline/`. */
export { MAX_VISIBLE_WORK_LOG_ENTRIES } from "./timeline/workRows";
export {
  TIMELINE_MINIMAP_ITEM_SPACING,
  TIMELINE_MINIMAP_MIN_ITEMS,
  TIMELINE_MINIMAP_MAX_HEIGHT_CSS,
  TIMELINE_MINIMAP_PERSISTENT_GUTTER,
  resolveTimelineMinimapHeightStyle,
  resolveTimelineMinimapTopPercent,
  resolveTimelineMinimapIndexFromPointer,
  TIMELINE_MINIMAP_GUTTER,
  resolveTimelineMinimapHasPersistentGutter,
  resolveTimelineMinimapCurrentIndex,
  resolveTimelineMinimapNavigationInteractive,
  TIMELINE_MINIMAP_HIT_STRIP_LEFT,
  TIMELINE_MINIMAP_HIT_STRIP_MAX_WIDTH,
  TIMELINE_MINIMAP_EXPANDED_HIT_STRIP_WIDTH,
  resolveTimelineMinimapHitStripWidth,
  resolveTimelineMinimapInteractiveWidth,
} from "./timeline/minimapGeometry";
export {
  TIMELINE_CONTENT_MAX_WIDTH,
  type TimelineEndState,
  resolveTimelineIsAtEnd,
} from "./timeline/timelineLayout";
export {
  type TimelineDurationMessage,
  computeMessageDurationStart,
  normalizeCompactToolLabel,
  resolveAssistantMessageCopyState,
} from "./timeline/messageMeta";
export type { TimelineLatestTurn, GutterMark, MessagesTimelineRow } from "./timeline/rowTypes";
export {
  type StableMessagesTimelineRowsState,
  computeStableMessagesTimelineRows,
} from "./timeline/stableRows";
export { deriveMessagesTimelineRows } from "./timeline/deriveRows";
export { markGutters } from "./timeline/gutterMarks";
