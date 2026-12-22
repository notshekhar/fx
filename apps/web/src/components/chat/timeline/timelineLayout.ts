/** Delta's reading column: lines stop here, and the column keeps to the left. */
export const TIMELINE_CONTENT_MAX_WIDTH = 760;

export interface TimelineEndState {
  readonly isAtEnd?: boolean;
  readonly isNearEnd?: boolean;
}

export function resolveTimelineIsAtEnd(state: TimelineEndState | undefined): boolean | undefined {
  return state?.isNearEnd ?? state?.isAtEnd;
}
